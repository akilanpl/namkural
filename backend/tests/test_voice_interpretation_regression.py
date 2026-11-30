import pytest


def interpret(client, transcript, language="ta"):
    response = client.post("/api/interpret", json={
        "transcript": transcript, "language": language,
        "explicit_identity": True, "care_actions": True, "today": "2026-12-02",
    })
    assert response.status_code == 200
    return response.json()


@pytest.mark.parametrize(("utterance", "kind"), [
    ("Lakshmi-ku next Tuesday PHC follow-up remind pannu.", "followup_create"),
    ("Lakshmi's PHC follow-up completed.", "followup_complete"),
    ("Move Lakshmi's PHC follow-up to next Friday.", "followup_reschedule"),
    ("Cancel Lakshmi's PHC follow-up.", "followup_cancel"),
])
def test_voice_followup_command_keeps_action_kind(client, utterance, kind):
    care = interpret(client, utterance)["care"]
    assert care["action"]["kind"] == kind
    assert care["field"] == "beneficiary"
    assert [item["id"] for item in care["choices"]] == [1, 2]
    if kind == "followup_create":
        r = client.post("/api/care/resolve", json={
            "action": care["action"], "field": "beneficiary", "choice": 1, "candidates": [1, 2],
        })
        assert r.json()["field"] is None
        assert r.json()["action"]["id"] is None


@pytest.mark.parametrize("utterance", [
    "Innikki Lakshmi veetukku ponen. Avanga ezhu maasam pregnant. Follow-up panninen.",
    "Lakshmi wife of Murugan. Seven months pregnant. Follow-up completed.",
])
def test_reported_visit_is_not_a_task_completion(client, utterance):
    result = interpret(client, utterance)
    assert not result.get("care")
    draft, = result["drafts"]
    assert draft["gestation_or_age_months"] == 7
    assert draft["missing"][-1] == "next_visit_date"


@pytest.mark.parametrize("lead", ["Innikki Lakshmi veetukku ponen.", "I saw Lakshmi today."])
def test_combined_visit_keeps_danger_and_single_linked_followup(client, lead):
    result = interpret(client, lead + " Avanga ezhu maasam pregnant. Follow-up completed. Severe headache irukku. Next PHC visit tomorrow. Follow-up reminder set pannunga.")
    assert not result.get("care_queue")
    draft, = result["drafts"]
    assert draft["danger_signs"] == ["severe_headache"]
    assert draft["gestation_or_age_months"] == 7
    assert draft["next_visit_date"] == "2026-12-03"
    assert draft["next_visit_place"] == "PHC"
    assert draft["beneficiary_id"] is None


def test_separate_actions_are_queued_after_visit(client):
    result = interpret(client, "Visited Lakshmi. Seven months pregnant. Follow-up completed tomorrow at PHC; also cancel Priya's follow-up.")
    assert len(result["drafts"]) == 1
    assert [draft["action"]["kind"] for draft in result["care_queue"]] == ["followup_cancel"]


def test_negation_and_unknown_identity(client):
    assert interpret(client, "Lakshmi is seven months pregnant. No bleeding. Next visit tomorrow.")["drafts"][0]["danger_signs"] == []
    assert interpret(client, "Visited Ranjitha. Next follow-up Tuesday.")["drafts"][0]["beneficiary_id"] is None


@pytest.mark.parametrize(("language", "text"), [
    ("en", "Visited Lakshmi. Seven months pregnant. Follow-up completed. Next visit tomorrow."),
    ("hi", "Aaj Priya ke newborn ko BCG lagwaya, agli visit Monday"),
])
def test_existing_language_visit_smoke(client, language, text):
    assert interpret(client, text, language)["drafts"]


def test_combined_confirmed_visit_creates_one_link_even_on_replay(client, visit_payload, confirm_visit):
    result = interpret(client, "Visited Lakshmi wife of Murugan. Seven months pregnant. Follow-up completed. Severe headache. Next PHC visit tomorrow. Remind me.")
    draft, = result["drafts"]
    assert draft["beneficiary_id"] == 1 and not result.get("care_queue")
    assert draft["danger_signs"] == ["severe_headache"]
    fields = ("beneficiary_id", "category", "activity", "services_given", "danger_signs",
              "gestation_or_age_months", "next_visit_date", "next_visit_place")
    payload = {**visit_payload, **{key: draft[key] for key in fields}, "transcript": draft["source_text"]}
    assert client.post("/api/visits", json=payload).status_code == 409
    saved = client.post("/api/visits", json=confirm_visit(payload))
    assert saved.status_code == 201
    assert client.post("/api/visits", json=payload).json()["duplicate"]
    links = [row for row in client.get("/api/followups").json() if row["visit_id"] == saved.json()["visit"]["id"]]
    assert len(links) == 1


def test_dated_reminder_sentence_does_not_replace_visit_date(client):
    result = interpret(client, "Innikki Lakshmi veetukku ponen. Avanga ezhu maasam pregnant. Follow-up completed. Next PHC visit tomorrow. Next Tuesday-ku reminder set pannunga.")
    draft, = result["drafts"]
    assert draft["next_visit_date"] == "2026-12-03"
    reminder, = result["care_queue"]
    assert reminder["action"]["kind"] == "followup_create"
    assert reminder["action"]["due"] == "2026-12-08"


def test_visit_intake_without_extractable_facts_still_has_a_form_draft(client):
    result = interpret(client, "Household visit.")
    assert result["intent"] == "record_visit"
    draft, = result["drafts"]
    assert draft["source_text"] == "Household visit."
    assert draft["missing"] == ["beneficiary", "category", "activity"]
