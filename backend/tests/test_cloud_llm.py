import json
import logging

import httpx
import pytest

from app.dialogue import interpret_turn
from app.providers.grounding import merge
from conftest import TODAY, UTTERANCES
from test_cloud_stt import stub
from test_groq_structured_v1 import candidate

BASE = "Visited Sunita. She is three months pregnant. Talked with the family. Booked Friday."
KEY = "secret-test-value"


def reply(*visits):
    return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps({"visits": visits})}}]})


def ask(client, text=BASE, **extra):
    response = client.post("/api/interpret", json={"transcript": text, "language": "en",
                                                  "today": TODAY.isoformat(), **extra})
    assert response.status_code == 200
    return response.json()


def enable(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "groq")
    monkeypatch.setenv("GROQ_API_KEY", KEY)


def test_l01_no_key(client, monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    stub(client, lambda _: pytest.fail("unexpected upstream call"))
    result = ask(client)
    assert result["engine"] == "rules" and result["llm"]["fallback_reason"] == "no_key"


@pytest.mark.parametrize(("proposal", "field", "expected", "changed"), [
    ({"activity": "awareness", "evidence": {"activity": "Talked with the family"}}, "activity", None, False),
    ({"services_given": ["iron_tablet"]}, "services_given", [], False),
    ({"activity": "referral", "evidence": {"activity": "never said"}}, "activity", None, False),
    ({"activity": "invented", "evidence": {"activity": "Talked with the family"}}, "activity", None, False),
    ({"gestation_or_age_months": 5, "evidence": {"gestation": "three months"}}, "gestation_or_age_months", 3, False),
])
def test_l02_to_l06(client, monkeypatch, proposal, field, expected, changed):
    enable(monkeypatch)

    valid = proposal.get("activity") != "invented"

    def handler(request):
        assert request.headers["authorization"] == f"Bearer {KEY}"
        payload = json.loads(request.content)
        assert payload["model"] == "openai/gpt-oss-120b"
        assert payload["temperature"] == 0 and payload["reasoning_effort"] == "low"
        assert payload["max_completion_tokens"] == 1200
        schema = payload["response_format"]["json_schema"]
        assert schema["strict"] and schema["schema"]["additionalProperties"] is False
        user = json.loads(payload["messages"][1]["content"])
        assert user == {"transcript": BASE, "language_hint": "en"}
        return reply(candidate(**proposal))

    stub(client, handler)
    result = ask(client)
    assert result["llm"]["used"] is valid
    assert result["llm"]["fallback_reason"] == ("no_grounded_enrichment" if valid else "invalid_schema")
    assert result["engine"] == ("rules+groq" if changed else "rules")
    assert result["drafts"][0][field] == expected
    if changed:
        assert result["drafts"][0]["field_confidence"][field] == 0.6


def test_l07_preserves_only_rules_danger_signs(client, monkeypatch):
    enable(monkeypatch)
    stub(client, lambda _: reply(candidate(danger_signs=["convulsions"], evidence={"danger_signs": "whole body shook"})))
    result = ask(client, "Sunita has bleeding; her whole body shook")
    assert result["drafts"][0]["danger_signs"] == ["bleeding"]
    assert result["engine"] == "rules" and not result["llm"]["used"]
    assert result["llm"]["fallback_reason"] == "invalid_schema"


@pytest.mark.parametrize(("upstream", "reason"), [(None, "timeout"), (429, "rate_limited"), (200, "invalid_json")])
def test_l08_to_l10_fallback(client, monkeypatch, upstream, reason):
    enable(monkeypatch)
    models = []

    def handler(request):
        models.append(json.loads(request.content)["model"])
        if upstream is None:
            raise httpx.ReadTimeout("timeout", request=request)
        return httpx.Response(upstream, text="{bad")

    stub(client, handler)
    result = ask(client)
    assert result["engine"] == "rules" and result["llm"]["fallback_reason"] == reason
    assert models == ["openai/gpt-oss-120b"]


def test_l11_schema_rejection_stays_strict(client, monkeypatch):
    enable(monkeypatch)
    formats = []

    def handler(request):
        formats.append(json.loads(request.content)["response_format"]["type"])
        if len(formats) == 1:
            return httpx.Response(400, text="JSON schema is unsupported")
        return reply({"activity": "awareness", "evidence": {"activity": "Talked with the family"}})

    stub(client, handler)
    result = ask(client)
    assert result["engine"] == "rules" and not result["llm"]["used"]
    assert result["llm"]["fallback_reason"] == "request_rejected"
    assert formats == ["json_schema"]


def test_l12_dates_and_l13_unknown_beneficiary(people):
    text = "Orchard next Tuesday"
    proposal = {"beneficiary_id": 999, "beneficiary_mention": "Orchard", "next_visit_date": "1900-01-01",
                "next_visit_phrase": "next Tuesday", "evidence": {"beneficiary": "Orchard", "next_visit": "next Tuesday"}}
    drafts, changed = merge([], [proposal], text, people, TODAY)
    assert changed and drafts[0].next_visit_date.isoformat() == "2026-12-08"
    assert drafts[0].beneficiary_id is None
    proposal["next_visit_phrase"] = "2026-12-08"
    assert merge([], [proposal], text + " 2026-12-08", people, TODAY) == ([], False)


def test_l14_l15_context_and_empty_are_skipped(client, monkeypatch, people):
    enable(monkeypatch)
    stub(client, lambda _: pytest.fail("unexpected upstream call"))
    draft = interpret_turn("Sunita follow-up", "en", people, TODAY).drafts[0].model_dump(mode="json")
    assert ask(client, "Tuesday", context={"draft": draft, "asking_field": "next_visit_date"})["llm"]["fallback_reason"] == "skipped"
    assert ask(client, "  ")["llm"]["fallback_reason"] == "skipped"


def test_l16_no_key_in_responses_or_logs(client, monkeypatch, caplog):
    enable(monkeypatch)
    monkeypatch.setenv("SARVAM_API_KEY", KEY)
    stub(client, lambda _: httpx.Response(500, text=KEY))
    with caplog.at_level(logging.INFO):
        assert KEY not in json.dumps(ask(client))
        assert KEY not in client.get("/api/health").text
        assert KEY not in client.post("/api/tts", json={"text": "example", "language": "en"}).text
    assert KEY not in caplog.text


@pytest.mark.parametrize("fixture", UTTERANCES, ids=[fixture["id"] for fixture in UTTERANCES])
def test_l17_keyless_equivalence(client, monkeypatch, people, fixture):
    monkeypatch.setenv("GROQ_API_KEY", "")
    stub(client, lambda _: pytest.fail("unexpected upstream call"))
    result = ask(client, fixture["transcript"], language=fixture["language"])
    expected = interpret_turn(fixture["transcript"], fixture["language"], people, TODAY).model_dump(mode="json")
    assert {key: result[key] for key in expected} == expected
    assert result["engine"] == "rules"


def test_l18_hallucinated_third_beneficiary_is_not_created(client, monkeypatch):
    enable(monkeypatch)
    stub(client, lambda _: reply({}, {}, {"beneficiary_id": 8, "beneficiary_mention": "Sunita",
                                         "activity": "referral", "evidence": {"activity": "made up"}}))
    result = ask(client, "Kavitha follow-up tomorrow. Then Priya BCG on Monday.")
    assert result["llm"]["fallback_reason"] == "invalid_schema"
    assert [draft["beneficiary_id"] for draft in result["drafts"]] == [6, 3]
