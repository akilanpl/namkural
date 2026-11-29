import re
from datetime import date
from typing import get_args

from ..dates import find_dates
from ..models import Activity, Category, DangerSign, FOLLOW_UP_ACTIVITIES, Place, Service, VisitDraft
from ..numbers import TOKEN_RE, normalize, parse_number

ARRAYS = {"services_given": get_args(Service), "danger_signs": get_args(DangerSign)}
SCALARS = {"category": ("category", get_args(Category)),
           "activity": ("activity", get_args(Activity)),
           "next_visit_place": ("place", get_args(Place))}


def quote(value, transcript: str) -> str:
    if isinstance(value, str):
        value = normalize(value)
        if value and value in transcript:
            return value
    return ""


def ground(proposal: dict, transcript: str, people: dict, today: date, draft: VisitDraft | None):
    evidence = proposal.get("evidence")
    evidence = evidence if isinstance(evidence, dict) else {}
    grounded = {}
    for field, (key, canonical) in SCALARS.items():
        value = proposal.get(field)
        if value in canonical and quote(evidence.get(key), transcript):
            grounded[field] = value

    for field, key in (("services_given", "services"), ("danger_signs", "danger_signs")):
        values = proposal.get(field)
        if isinstance(values, list) and quote(evidence.get(key), transcript):
            grounded[field] = [item for item in ARRAYS[field] if item in values]

    identity = proposal.get("beneficiary_id")
    mention = quote(proposal.get("beneficiary_mention"), transcript)
    if (draft is None or (draft.beneficiary_id is None and not draft.ambiguous.get("beneficiary"))):
        if type(identity) is int and identity in people and mention and quote(evidence.get("beneficiary"), transcript):
            grounded["beneficiary_id"] = identity
            grounded["beneficiary_name"] = people[identity]["name"]

    months = proposal.get("gestation_or_age_months")
    category = (draft.category if draft else None) or grounded.get("category")
    low, high = (1, 10) if category == "pregnant" else (0, 60)
    number_evidence = quote(evidence.get("gestation"), transcript)
    # Digit ordinals are tokenized as one word by the Phase 1 tokenizer.
    numbers = {parse_number(re.sub(r"^(\d+)(?:st|nd|rd|th|வது)$", r"\1", token))
               for token in TOKEN_RE.findall(number_evidence)}
    if type(months) is int and low <= months <= high and months in numbers:
        grounded["gestation_or_age_months"] = months

    for field, phrase_key, evidence_key, index in (
        ("visit_date", "visit_phrase", "visit_date", 0),
        ("next_visit_date", "next_visit_phrase", "next_visit", 1),
    ):
        phrase = quote(proposal.get(phrase_key), transcript)
        if phrase and quote(evidence.get(evidence_key), transcript) and not re.search(r"\b\d{4}-\d{2}-\d{2}\b", phrase):
            resolved = find_dates(phrase, today)[index]
            if resolved is not None:
                grounded[field] = resolved
    return grounded


def merge(drafts: list[VisitDraft], proposals: list[dict], transcript: str, beneficiaries: list,
          today: date) -> tuple[list[VisitDraft], bool]:
    merged = [draft.model_copy(deep=True) for draft in drafts]
    normalized = normalize(transcript)
    people = {person["id"]: person for person in beneficiaries}
    used = set()
    contributed = False
    for index, proposal in enumerate(proposals[:5]):
        candidate = proposal.get("beneficiary_id")
        by_id = next((i for i, draft in enumerate(drafts) if draft.beneficiary_id is not None
                      and draft.beneficiary_id == candidate), None)
        target = by_id if by_id is not None else index
        draft = merged[target] if target < len(drafts) else None
        if target in used:
            continue
        values = ground(proposal, normalized, people, today, draft)
        if draft is None:
            if not any(values.values()):
                continue
            if drafts and ("beneficiary_id" not in values or any(
                item.beneficiary_id == values["beneficiary_id"] for item in merged
            )):
                continue
            draft = VisitDraft(beneficiary_id=None, beneficiary_name=None, category=None,
                               gestation_or_age_months=None, activity=None, services_given=[], danger_signs=[],
                               visit_date=values.pop("visit_date", today), next_visit_date=None, next_visit_place=None,
                               field_confidence={}, missing=[], ambiguous={}, source_text=transcript)
            if draft.visit_date != today:
                draft.field_confidence["visit_date"] = 0.6
            merged.append(draft)
            contributed = True
        used.add(target)
        for field, value in values.items():
            current = getattr(draft, field)
            if field in ARRAYS:
                if not set(value).difference(current):
                    continue
                value = [item for item in ARRAYS[field] if item in current or item in value]
            elif current is not None:
                continue
            setattr(draft, field, value)
            if not current:
                draft.field_confidence[field] = 0.6
            contributed = True

        draft.missing = [key for key, value in (("beneficiary", draft.beneficiary_id),
                         ("category", draft.category), ("activity", draft.activity)) if value is None]
        if draft.activity in FOLLOW_UP_ACTIVITIES and draft.next_visit_date is None:
            draft.missing.append("next_visit_date")
    return merged, contributed
