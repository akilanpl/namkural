import json

import httpx
import pytest

from test_cloud_stt import stub
from test_voice_core import TURN, interpret

KEY = "synthetic-test-key"


def enable(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "groq")
    monkeypatch.setenv("GROQ_API_KEY", KEY)


def candidate(**values):
    fields = dict(beneficiary_mention=None, relationship_phrase=None, category=None,
                  gestation_or_age_months=None, activity=None, services_given=[],
                  next_visit_phrase=None, next_visit_place=None, visit_phrase=None)
    proof = dict.fromkeys(("beneficiary", "relationship", "category", "gestation", "activity",
                           "services", "next_visit", "place", "visit_date"))
    fields.update(values)
    fields["evidence"] = {**proof, **values.get("evidence", {})}
    return fields


def reply(*visits):
    return httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {
        "content": json.dumps({"visits": visits})}}]})


@pytest.mark.parametrize("mode,key,provider,reason", [
    ("rules", "", "rules", "no_key"), ("rules", KEY, "rules", "rules_selected"),
    ("groq", "", "rules", "no_key"),
])
def test_key_and_provider_are_independent(client, monkeypatch, mode, key, provider, reason):
    monkeypatch.setenv("LLM_PROVIDER", mode)
    monkeypatch.setenv("GROQ_API_KEY", key)
    stub(client, lambda _: pytest.fail("unexpected cloud request"))
    health = client.get("/api/health")
    assert health.json()["keys"]["groq"] == bool(key)
    assert health.json()["providers"]["llm"] == provider and KEY not in health.text
    assert interpret(client, TURN)["llm"]["fallback_reason"] == reason


def test_strict_contract_and_core_facts(client, monkeypatch):
    enable(monkeypatch)
    calls = []

    def upstream(request):
        calls.append(request)
        body = json.loads(request.content)
        assert request.headers["authorization"] == "Bearer " + KEY
        assert body["model"] == "openai/gpt-oss-120b"
        contract = body["response_format"]["json_schema"]
        assert contract["strict"] is True
        for schema in [contract["schema"], *contract["schema"]["$defs"].values()]:
            assert not schema["additionalProperties"]
            assert set(schema["required"]) == set(schema["properties"])
        assert json.loads(body["messages"][1]["content"]) == {"transcript": TURN, "language_hint": "ta"}
        return reply(candidate(beneficiary_mention="Lakshmi", category="pregnant", gestation_or_age_months=7,
                               activity="follow_up", next_visit_place="PHC",
                               evidence={"beneficiary": "Lakshmi", "category": "pregnant", "gestation": "ezhu maasam",
                                         "activity": "Follow-up panninen", "place": "PHC"}))

    stub(client, upstream)
    result = interpret(client, TURN)
    assert result["llm"]["used"] and len(calls) == 1
    draft, = result["drafts"]
    assert draft["beneficiary_id"] is None
    assert [candidate["id"] for candidate in draft["ambiguous"]["beneficiary"]] == [1, 2]
    assert (draft["category"], draft["gestation_or_age_months"], draft["activity"], draft["next_visit_place"]
            ) == ("pregnant", 7, "follow_up", "PHC")
    assert draft["next_visit_date"] is None
    answer = interpret(client, "முருகன் மனைவி", {"draft": draft, "asking_field": "beneficiary"})
    assert len(calls) == 1
    assert answer["drafts"][0]["beneficiary_id"] == 1
    assert answer["drafts"][0]["missing"] == ["next_visit_date"]


def test_grounded_missing_field_can_be_enriched_without_changing_identity(client, monkeypatch):
    enable(monkeypatch)
    stub(client, lambda _: reply(candidate(gestation_or_age_months=7, evidence={"gestation": "month seven of her pregnancy"})))
    result = interpret(client, "Lakshmi wife of Selvam is pregnant and in month seven of her pregnancy. Follow-up completed.")
    draft, = result["drafts"]
    assert result["engine"] == "rules+groq"
    assert draft["beneficiary_id"] == 2 and draft["gestation_or_age_months"] == 7
    assert draft["field_provenance"]["gestation_or_age_months"] == "groq"
    assert draft["field_provenance"]["category"] == "rules"


@pytest.mark.parametrize("code,reason", [
    (400, "request_rejected"), (401, "authentication"), (404, "model_unavailable"),
    (429, "rate_limited"), (500, "upstream_error"), (None, "timeout"), ("network", "network"),
])
def test_failures_keep_rules_without_retry_or_body_disclosure(client, monkeypatch, caplog, code, reason):
    enable(monkeypatch)
    calls = []

    def upstream(request):
        calls.append(request)
        if code is None:
            raise httpx.ReadTimeout(TURN, request=request)
        if code == "network":
            raise httpx.ConnectError(TURN, request=request)
        return httpx.Response(code, text=KEY + TURN)

    stub(client, upstream)
    result = interpret(client, TURN)
    assert len(calls) == 1 and result["llm"]["fallback_reason"] == reason
    assert result["engine"] == "rules" and result["drafts"][0]["activity"] == "follow_up"
    assert KEY not in json.dumps(result) and KEY not in caplog.text and TURN not in caplog.text


@pytest.mark.parametrize("body,reason", [
    ([], "empty_or_oversized"), ([{"beneficiary_id": 8}], "invalid_schema"),
    ([candidate(danger_signs=["bleeding"])], "invalid_schema"),
])
def test_rejects_empty_and_forbidden_fields(client, monkeypatch, body, reason):
    enable(monkeypatch)
    stub(client, lambda _: reply(*body))
    result = interpret(client, "Lakshmi. No bleeding. Next follow-up appointment at PHC.")
    assert result["engine"] == "rules" and result["llm"]["fallback_reason"] == reason
    draft, = result["drafts"]
    assert draft["danger_signs"] == [] and draft["activity"] is None and draft["beneficiary_id"] is None


def test_conflicting_grounded_date_requires_clarification(client, monkeypatch):
    enable(monkeypatch)
    stub(client, lambda _: reply(candidate(next_visit_phrase="Tuesday", evidence={"next_visit": "Tuesday"})))
    result = interpret(client, "Lakshmi wife of Murugan is seven months pregnant. Follow-up done. Next visit Tuesday or Friday.")
    draft, = result["drafts"]
    assert draft["next_visit_date"] == "2026-12-04"
    assert draft["missing"] == draft["field_conflicts"] == ["next_visit_date"]
    answer = interpret(client, "Tuesday", {"draft": draft, "asking_field": "next_visit_date"})
    assert answer["drafts"][0]["field_conflicts"] == []
    assert answer["drafts"][0]["next_visit_date"] == "2026-12-01"


def test_corrected_transcript_has_user_provenance(client, monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "rules")
    response = client.post("/api/interpret", json={"transcript": TURN, "language": "ta",
                           "explicit_identity": True, "transcript_corrected": True})
    assert response.json()["drafts"][0]["field_provenance"]["activity"] == "user_corrected"


def test_incorrect_model_falls_back_before_outbound_request(client, monkeypatch):
    enable(monkeypatch)
    monkeypatch.setenv("GROQ_MODEL", "not-a-supported-model")
    stub(client, lambda _: pytest.fail("unexpected cloud request"))
    assert interpret(client, TURN)["llm"]["fallback_reason"] == "unsupported_model"


@pytest.mark.parametrize("phrase", ["Follow-up was cancelled", "Follow-up was requested", "Follow-up is planned"])
def test_future_or_cancelled_followup_cannot_be_completed(client, monkeypatch, phrase):
    enable(monkeypatch)
    stub(client, lambda _: reply(candidate(activity="follow_up", evidence={"activity": phrase})))
    result = interpret(client, f"Lakshmi, seven months pregnant. {phrase}. Next PHC visit.")
    assert result["drafts"][0]["activity"] is None


@pytest.mark.parametrize("setting,reason", [("CLOUD_RATE_PER_MIN", "rate_limited"), ("CLOUD_DAILY_CAP", "cap")])
def test_explicit_groq_mode_preserves_shared_limits(client, monkeypatch, setting, reason):
    from test_cloud_stt import upload

    enable(monkeypatch)
    monkeypatch.setenv("SARVAM_API_KEY", "synthetic-test-key")
    monkeypatch.setenv(setting, "1")
    calls = []

    def upstream(request):
        calls.append(request)
        return httpx.Response(200, json={"transcript": "வணக்கம்"})

    stub(client, upstream)
    assert upload(client).status_code == 200
    assert interpret(client, TURN)["llm"]["fallback_reason"] == reason
    assert len(calls) == 1


def test_valid_shape_cannot_ground_an_unrelated_referral_or_negated_danger(client, monkeypatch):
    enable(monkeypatch)
    stub(client, lambda _: reply(candidate(activity="referral", evidence={"activity": "lunch"})))
    result = interpret(client, "Sunita mentioned lunch. She has no bleeding.")
    draft, = result["drafts"]
    assert result["llm"]["used"] and result["engine"] == "rules"
    assert draft["activity"] is None and draft["danger_signs"] == []
