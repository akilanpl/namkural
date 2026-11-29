import pytest

from app.extractor import danger_signs, extract
from app.numbers import normalize
from app.providers.grounding import merge
from conftest import TODAY
from test_cloud_llm import ask, enable, reply
from test_cloud_stt import stub
from test_groq_structured_v1 import candidate


@pytest.mark.parametrize(("text", "expected"), [
    ("She has bleeding.", ["bleeding"]),
    ("She has no bleeding.", []),
    ("She does not have bleeding.", []),
    ("No headache or bleeding.", []),
    ("She denies severe headache.", []),
    ("Baby is not moving.", ["no_fetal_movement"]),
    ("No fetal movement.", ["no_fetal_movement"]),
    ("Bleeding and no severe headache.", ["bleeding"]),
    ("No bleeding, but severe headache.", ["severe_headache"]),
    ("இரத்தப்போக்கு", ["bleeding"]),
    ("ரத்தம் வருது", ["bleeding"]),
    ("ரத்தப்போக்கு இல்லை", []),
    ("குழந்தை அசையவில்லை", ["no_fetal_movement"]),
    ("खून आ रहा", ["bleeding"]),
    ("ब्लीडिंग नहीं", []),
    ("बच्चा हिल नहीं रहा", ["no_fetal_movement"]),
])
def test_deterministic_danger_signs(text, expected):
    assert danger_signs(normalize(text), "pregnant") == expected


def test_groq_cannot_restore_negated_bleeding(client, monkeypatch):
    enable(monkeypatch)
    stub(client, lambda _: reply(candidate(beneficiary_id=8, danger_signs=["bleeding"],
                                           evidence={"danger_signs": "no bleeding"})))
    result = ask(client, "Sunita has no bleeding.")
    assert not result["llm"]["used"] and result["engine"] == "rules"
    assert result["llm"]["fallback_reason"] == "invalid_schema"
    assert result["drafts"][0]["danger_signs"] == []


def test_lunch_cannot_support_referral(client, monkeypatch):
    enable(monkeypatch)
    stub(client, lambda _: reply(candidate(activity="referral", evidence={"activity": "lunch"})))
    result = ask(client, "Sunita mentioned lunch.")
    assert result["llm"]["used"] and result["engine"] == "rules"
    assert result["drafts"][0]["activity"] is None


def test_wrong_id_cannot_be_grounded_by_someone_elses_name(people):
    proposal = {"beneficiary_id": 3, "beneficiary_mention": "Sunita", "evidence": {"beneficiary": "Sunita"}}
    assert merge([], [proposal], "Sunita", people, TODAY) == ([], False)


def test_identity_evidence_can_disambiguate_using_husband_but_cannot_replace_ambiguity(people):
    text = "Lakshmi Murugan"
    proposal = {"beneficiary_id": 1, "beneficiary_mention": "Lakshmi",
                "evidence": {"beneficiary": text}}
    drafts, changed = merge([], [proposal], text, people, TODAY)
    assert changed and drafts[0].beneficiary_id == 1
    proposal["evidence"]["beneficiary"] = "Lakshmi"
    assert merge([], [proposal], text, people, TODAY) == ([], False)
    rules = extract("Lakshmi", "en", people, TODAY).drafts
    assert merge(rules, [proposal], "Lakshmi", people, TODAY) == (rules, False)


def test_multi_visit_match_uses_id_and_local_evidence_even_when_proposals_are_reversed(people):
    text = "Sunita referral. Priya vaccination BCG Monday."
    rules = extract(text, "en", people, TODAY).drafts
    assert [draft.beneficiary_id for draft in rules] == [8, 3]
    rules[1].services_given = []  # Exercise fill-only grounding on a known-empty field.
    sunita = {"beneficiary_id": 8, "beneficiary_mention": "Sunita", "services_given": ["bcg"],
              "next_visit_phrase": "Monday", "evidence": {"beneficiary": "Sunita", "services": "BCG", "next_visit": "Monday"}}
    priya = {"beneficiary_id": 3, "beneficiary_mention": "Priya", "services_given": ["bcg", "ors"],
             "evidence": {"beneficiary": "Priya", "services": "BCG"}}
    drafts, changed = merge(rules, [priya, sunita], text, people, TODAY)
    assert changed and drafts[0] == rules[0]
    assert drafts[0].services_given == [] and drafts[0].next_visit_date is None
    assert drafts[1].services_given == ["bcg"]
    assert drafts[1].field_confidence["services_given"] == 0.6
    assert rules[1].services_given == []
    priya.pop("beneficiary_id")
    assert merge(rules, [priya], text, people, TODAY) == (rules, False)


def test_only_supported_fields_fill_and_existing_values_stay(people):
    text = "Sunita three months pregnant, next Tuesday at PHC, iron and folic acid, ANC."
    draft = extract(text, "en", people, TODAY).drafts[0]
    draft.activity = None  # Isolate activity fill from deterministic extraction.
    draft.services_given = ["iron_tablet"]
    proposal = {
        "beneficiary_id": 8, "beneficiary_mention": "Sunita",
        "activity": "anc_visit", "category": "child", "next_visit_place": "CHC",
        "gestation_or_age_months": 7, "services_given": ["iron_tablet", "folic_acid"],
        "next_visit_phrase": "2026-01-01",
        "evidence": {"beneficiary": "Sunita", "activity": "ANC", "category": "pregnant",
                     "place": "PHC", "gestation": "three months", "services": "iron and folic acid",
                     "next_visit": "next Tuesday"},
    }
    merged, changed = merge([draft], [proposal], text, people, TODAY)
    actual = merged[0]
    assert changed and actual.activity == "anc_visit" and actual.field_confidence["activity"] == 0.6
    assert (actual.category, actual.next_visit_place, actual.gestation_or_age_months) == ("pregnant", "PHC", 3)
    assert actual.services_given == ["iron_tablet"]
    assert actual.next_visit_date.isoformat() == "2026-12-08"
    assert draft.activity is None


def test_next_date_requires_local_resolvable_phrase_in_its_evidence(people):
    text = "Sunita follow-up in the future."
    drafts = extract(text, "en", people, TODAY).drafts
    for phrase, evidence in [("2026-12-08", "follow-up"), ("in the future", "in the future"),
                             ("Tuesday", "Sunita")]:
        proposal = {"next_visit_phrase": phrase, "evidence": {"next_visit": evidence}}
        assert merge(drafts, [proposal], text, people, TODAY) == (drafts, False)
