import pytest

from test_voice_interpretation_regression import interpret


@pytest.mark.parametrize(("text", "language", "expected"), [
    ("Innikki Lakshmi veetukku ponen. Avanga ezhu maasam pregnant. Follow-up panninen. Adutha visit PHC-la.", "ta",
     {"category": "pregnant", "gestation_or_age_months": 7, "activity": "follow_up", "next_visit_place": "PHC"}),
    ("இன்று லட்சுமி வீட்டிற்குச் சென்றேன். அவர் ஏழு மாத கர்ப்பிணி. அடுத்த சந்திப்பு PHC-ல்.", "ta",
     {"category": "pregnant", "gestation_or_age_months": 7, "next_visit_place": "PHC"}),
    ("Visited Sunita today. She is three months pregnant. Follow-up completed. Next visit Tuesday at PHC.", "en",
     {"beneficiary_id": 8, "gestation_or_age_months": 3, "activity": "follow_up", "next_visit_place": "PHC"}),
    ("Aaj Priya ke newborn ko BCG lagwaya. Agli visit Monday ko PHC mein hai.", "hi",
     {"beneficiary_id": 3, "category": "newborn", "services_given": ["bcg"], "next_visit_place": "PHC"}),
])
def test_campaign_multilingual_structured_intake(client, text, language, expected):
    result = interpret(client, text, language)
    assert result["intent"] == "record_visit"
    draft, = result["drafts"]
    assert {key: draft[key] for key in expected} == expected


def test_campaign_conflicting_duration_cannot_be_silently_selected(client):
    result = interpret(client, "Lakshmi is seven months pregnant. Actually eight months pregnant.")
    draft, = result["drafts"]
    assert draft["gestation_or_age_months"] is None
    assert "gestation_or_age_months" in draft["field_conflicts"]
    assert "gestation_or_age_months" in draft["missing"]


def test_campaign_planned_vaccination_reminder_is_not_suppressed(client):
    result = interpret(client, "Priya oda baby-ku BCG vaccination next Monday. Reminder create pannunga.")
    assert result["intent"] == "care_action"
    assert result["drafts"] == []
    action = result["care"]["action"]
    assert (action["kind"], action["beneficiary_id"], action["due"]) == ("followup_create", 3, "2026-12-07")


def test_campaign_ambiguous_task_update_asks_without_a_draft(client, counts):
    before = counts()
    result = interpret(client, "Lakshmi follow-up update pannunga.")
    assert result["intent"] == "unknown"
    assert result["warnings"] == ["care_intent_unclear"]
    assert not result["drafts"] and not result.get("care")
    assert counts() == before
