from copy import deepcopy

import pytest

from app.extractor import extract
from conftest import TODAY, UTTERANCES


@pytest.mark.parametrize("fixture", UTTERANCES, ids=[fixture["id"] for fixture in UTTERANCES])
def test_utterance(fixture, people):
    result = extract(fixture["transcript"], fixture["language"], people, TODAY).model_dump(mode="json")
    expected = fixture["expect"]
    assert len(result["drafts"]) == expected["drafts"]
    assert set(expected.get("warnings_contain", [])) <= set(result["warnings"])
    for index, draft in enumerate(result["drafts"]):
        for field, value in expected[f"d{index}"].items():
            if field == "ambiguous_beneficiary_ids":
                assert {person["id"] for person in draft["ambiguous"]["beneficiary"]} == set(value)
            elif field in {"missing", "danger_signs"}:
                assert set(draft[field]) == set(value)
            else:
                assert draft[field] == value


def test_extractor_does_not_mutate_beneficiaries(people, first_utterance):
    original = deepcopy(people)
    extract(first_utterance["transcript"], first_utterance["language"], people, TODAY)
    assert people == original
