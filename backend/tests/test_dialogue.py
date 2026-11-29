import json
from pathlib import Path

import pytest

from app.dialogue import interpret_turn
from app.models import DialogueContext, VisitDraft
from conftest import TODAY

CASES = json.loads((Path(__file__).parent / "fixtures/dialogue_turns.json").read_text(encoding="utf-8"))
BASE = dict(beneficiary_id=None, beneficiary_name=None, category=None, activity="follow_up",
            gestation_or_age_months=None, services_given=[], danger_signs=[], next_visit_place=None,
            next_visit_date="2026-12-04", visit_date="2026-12-02", field_confidence={},
            missing=["beneficiary", "category"], ambiguous={}, source_text="")


def context(name, asking, people):
    fields = {
        "C_DATE": dict(beneficiary_id=1, beneficiary_name="Lakshmi", category="pregnant",
                       gestation_or_age_months=7, next_visit_date=None, next_visit_place="PHC",
                       missing=["next_visit_date"]),
        "C_AMB": dict(ambiguous={"beneficiary": people[:2]}),
        "C_NOBEN": {},
        "C_NOACT": dict(beneficiary_id=4, beneficiary_name="Meenakshi", category="pregnant",
                        gestation_or_age_months=4, activity=None, next_visit_date=None,
                        danger_signs=["severe_headache", "convulsions"], missing=["activity"]),
        "C_FULL": dict(beneficiary_id=8, beneficiary_name="Sunita", category="pregnant",
                       gestation_or_age_months=3, activity="anc_visit", services_given=["iron_tablet"],
                       next_visit_place="PHC", missing=[]),
    }
    return DialogueContext(draft=VisitDraft(**{**BASE, **fields[name]}), asking_field=asking)


@pytest.mark.parametrize("case", CASES, ids=[case["id"] for case in CASES])
def test_turn(case, client, people, counts):
    payload = {"transcript": case["transcript"], "language": "ta", "today": TODAY.isoformat()}
    if case["context"]:
        payload["context"] = context(case["context"], case["asking_field"], people).model_dump(mode="json")
    before = counts()
    response = client.post("/api/interpret", json=payload)
    assert response.status_code == 200
    result = response.json()
    for key, expected in case["expect"].items():
        if key == "drafts":
            assert len(result["drafts"]) == expected
        elif key in {"intent", "answered", "correction_field", "command"}:
            assert result[key] == expected
        elif key == "ambiguous_ids":
            assert {person["id"] for person in result["drafts"][0]["ambiguous"]["beneficiary"]} == set(expected)
        elif key in {"missing", "danger_signs"}:
            assert set(result["drafts"][0][key]) == set(expected)
        else:
            assert result["drafts"][0][key] == expected
    assert counts() == before


def test_merge_does_not_mutate_inputs(people):
    turn = context("C_DATE", "next_visit_date", people)
    before = turn.model_copy(deep=True)
    result = interpret_turn("Tuesday, she has bleeding", "en", people, TODAY, turn)
    assert result.drafts[0].danger_signs == ["bleeding"]
    assert result.drafts[0] is not turn.draft
    assert turn == before


def test_missing_context_field_is_unknown(client, people):
    turn = context("C_DATE", None, people)
    payload = {"transcript": "Tuesday", "language": "en", "context": {"draft": turn.draft.model_dump(mode="json")}}
    response = client.post("/api/interpret", json=payload)
    assert response.status_code == 200
    assert response.json()["intent"] == "unknown"


def test_ambiguous_name_can_be_narrowed_by_husband(people):
    turn = context("C_AMB", "beneficiary", people)
    result = interpret_turn("Lakshmi, Murugan", "en", people, TODAY, turn)
    assert result.answered
    assert result.drafts[0].beneficiary_id == 1
    assert result.drafts[0].gestation_or_age_months is None
