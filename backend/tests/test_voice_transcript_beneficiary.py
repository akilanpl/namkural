import pytest

from app.extractor import extract
from test_voice_core import TODAY, interpret


@pytest.mark.parametrize("name", ["Lakshmi-ku", "Laxmi", "லட்சுமிக்கு", "LAKSHMI"])
def test_aliases_keep_all_facts_when_identity_is_ambiguous(client, name):
    draft, = interpret(client, f"Next PHC visit Tuesday. Follow-up completed. {name} ezhu maasam pregnant.")["drafts"]
    assert draft["beneficiary_mention"]
    assert draft["beneficiary_id"] is None
    assert [person["id"] for person in draft["ambiguous"]["beneficiary"]] == [1, 2]
    assert (draft["category"], draft["gestation_or_age_months"], draft["activity"],
            draft["next_visit_place"], draft["next_visit_date"]) == ("pregnant", 7, "follow_up", "PHC", "2026-12-01")


def test_late_beneficiary_answer_populates_candidates_and_preserves_draft(client):
    draft, = interpret(client, "Seven months pregnant. Follow-up done. Next PHC visit.")["drafts"]
    response = interpret(client, "Lakshmi", {"draft": draft, "asking_field": "beneficiary"})
    updated, = response["drafts"]
    assert not response["answered"]
    assert updated["beneficiary_mention"] == "lakshmi"
    assert [person["id"] for person in updated["ambiguous"]["beneficiary"]] == [1, 2]
    repeated = interpret(client, "Lakshmi", {"draft": updated, "asking_field": "beneficiary"})
    assert not repeated["answered"]
    answer = interpret(client, "Murugan-oda wife", {"draft": updated, "asking_field": "beneficiary"})
    assert answer["answered"]
    resolved, = answer["drafts"]
    assert resolved["beneficiary_id"] == 1 and resolved["missing"] == ["next_visit_date"]
    assert (resolved["gestation_or_age_months"], resolved["activity"], resolved["next_visit_place"]) == (7, "follow_up", "PHC")


def test_unknown_mention_and_future_followup_do_not_invent_visit_facts(client):
    draft, = interpret(client, "I visited Ranjitha. Next follow-up appointment is Tuesday at PHC.")["drafts"]
    assert draft["beneficiary_mention"] == "Ranjitha"
    assert draft["beneficiary_id"] is None and draft["ambiguous"] == {}
    assert draft["activity"] is None and draft["gestation_or_age_months"] is None


def test_unique_registered_alias_resolves_without_health_context(people):
    from datetime import date

    draft, = extract("I visited Lakshmi.", "ta", people[:1], date.fromisoformat(TODAY), explicit_identity=True).drafts
    assert draft.beneficiary_id == 1
    assert draft.category == "pregnant"
    assert draft.field_provenance["category"] == "register"
    assert "category" not in draft.field_evidence


def test_complete_speech_hints_are_independent_of_private_register():
    from app.providers.sarvam_stt import keyterms

    terms = keyterms("ta", complete=True)
    assert {"PHC", "ASHA", "follow-up"} <= set(terms)
    assert not {"Lakshmi", "லட்சுமி", "Murugan", "Selvam"}.intersection(terms)


def test_transcript_evidence_is_retained_across_identity_resolution(client):
    draft, = interpret(client, "Lakshmi, seven months pregnant. Follow-up completed. Next PHC visit.")["drafts"]
    evidence = draft["field_evidence"]
    assert evidence["gestation_or_age_months"] == {"text": "seven months", "kind": "normalized"}
    answer = interpret(client, "முருகன் மனைவி", {"draft": draft, "asking_field": "beneficiary"})
    updated, = answer["drafts"]
    assert updated["field_evidence"]["gestation_or_age_months"] == evidence["gestation_or_age_months"]
    assert updated["field_evidence"]["beneficiary"]["text"] == "முருகன் மனைவி"
