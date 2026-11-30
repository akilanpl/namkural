from datetime import date
from typing import get_args

from .dates import find_dates
from .extractor import affirmative_terms, best_matches, choose_activity, danger_signs, extract, mentions, resolve, spoken_mention
from .lexicon import CATEGORIES, COMMANDS, DANGERS, FIELD_WORDS, NO, PLACES, SERVICES, YES, matches
from .models import FOLLOW_UP_ACTIVITIES, Candidate, DialogueContext, DialogueResult, FieldEvidence, Service
from .numbers import TOKEN_RE, normalize, parse_number, quantities


def matching_field(text: str):
    found = {field for _, field, _ in matches(text, FIELD_WORDS)}
    return next((field for field in FIELD_WORDS if field in found), None)


def beneficiary_answer(text, draft, beneficiaries, *, explicit_identity=False):
    ambiguous = draft.ambiguous.get("beneficiary", [])
    allowed = {candidate.id for candidate in ambiguous}
    people = [person for person in beneficiaries if not allowed or person["id"] in allowed]
    found = mentions(text, people, prefer_full_alias=explicit_identity)
    if explicit_identity and found:
        person, _, candidates = resolve({p["id"]: p for p in people}, found, text, None, None, True)
        if person is None and not allowed:
            draft.beneficiary_mention = spoken_mention(text, people, found)
            draft.ambiguous.update(candidates)
            return False
        if person is not None:
            found = [{person["id"]: 1.0}]
    scores = {}
    for mention in found:
        for person_id, confidence in mention.items():
            scores[person_id] = max(confidence, scores.get(person_id, 0))
    if allowed:
        auxiliary = {}
        tokens = TOKEN_RE.findall(text)
        for person in people:
            aliases = [person["husband_name"], person["village"], *person["husband_aliases"]]
            score = best_matches(tokens, [alias for alias in aliases if alias])
            if score and (not explicit_identity or score == 1):
                auxiliary[person["id"]] = score
        if auxiliary:
            common = scores.keys() & auxiliary.keys()
            if common:
                scores = {person_id: max(scores[person_id], auxiliary[person_id]) for person_id in common}
            elif not scores:
                scores = auxiliary
            else:
                scores.update(auxiliary)
    selected = [person for person in people if person["id"] in scores]
    if len(selected) != 1:
        if allowed and 1 < len(selected) < len(allowed):
            draft.ambiguous["beneficiary"] = [Candidate.model_validate(person) for person in selected]
        return False
    person = selected[0]
    score = 1.0 if scores[person["id"]] == 1 else 0.9
    for field, value in (("beneficiary_id", person["id"]), ("beneficiary_name", person["name"])):
        setattr(draft, field, value)
        draft.field_confidence[field] = score
    draft.ambiguous.pop("beneficiary", None)
    if explicit_identity:
        draft.beneficiary_mention = draft.beneficiary_mention or spoken_mention(text, people, found)
    if draft.category is None:
        draft.category = person["category"]
        draft.field_confidence["category"] = 0.7
        draft.field_provenance["category"] = "register"
    return True


def apply_answer(text, draft, asking, beneficiaries, today, *, explicit_identity=False):
    categories = affirmative_terms(text, CATEGORIES, explicit_identity)
    category = next((item for item in CATEGORIES if item in categories), None)
    months = next((value for _, value, unit in quantities(text) if unit == "month" and value <= 60), None)
    if asking == "gestation_or_age_months" and months is None:
        months = parse_number(text)
    services = affirmative_terms(text, SERVICES, explicit_identity)
    _, next_date = find_dates(text, today)
    places = list(matches(text, PLACES))
    answered = False

    def assign(field, value):
        if value is None or (field != asking and getattr(draft, field) is not None
                             and draft.field_provenance.get(field) != "register"):
            return False
        setattr(draft, field, value)
        draft.field_confidence[field] = 1.0
        if field == asking and field in draft.field_conflicts:
            draft.field_conflicts.remove(field)
        if explicit_identity:
            draft.field_provenance[field] = "user_corrected"
            draft.field_evidence[field] = FieldEvidence(text=text, kind="normalized")
        return field == asking

    if asking == "beneficiary":
        answered = beneficiary_answer(text, draft, beneficiaries, explicit_identity=explicit_identity)
        if explicit_identity:
            if answered:
                draft.field_evidence["beneficiary"] = FieldEvidence(text=text, kind="normalized")
                draft.missing = [item for item in draft.missing if item != "beneficiary"]
            return answered
    answered |= assign("category", category)
    if asking != "beneficiary" and draft.beneficiary_id is None:
        beneficiary_answer(text, draft, beneficiaries, explicit_identity=explicit_identity)
    low, high = (1, 10) if draft.category == "pregnant" else (0, 60)
    if months is not None and low <= months <= high:
        answered |= assign("gestation_or_age_months", months)
    answered |= assign("activity", choose_activity(text, draft.category, services, strict=explicit_identity))
    answered |= assign("next_visit_date", next_date)
    assign("next_visit_place", places[-1][1] if places else None)

    for field, values, order in (
        ("services_given", services, get_args(Service)),
        ("danger_signs", danger_signs(text, draft.category), DANGERS),
    ):
        if values:
            combined = set(getattr(draft, field)).union(values)
            setattr(draft, field, [value for value in order if value in combined])
            draft.field_confidence[field] = 1.0

    draft.missing = [name for name, value in (
        ("beneficiary", draft.beneficiary_id), ("category", draft.category), ("activity", draft.activity)
    ) if value is None]
    if draft.activity in FOLLOW_UP_ACTIVITIES and draft.next_visit_date is None:
        draft.missing.append("next_visit_date")
    draft.missing = list(dict.fromkeys([*draft.missing, *draft.field_conflicts]))
    return answered


def interpret_turn(transcript: str, language: str, beneficiaries: list, today: date,
                   context: DialogueContext | None = None, *, explicit_identity: bool = False) -> DialogueResult:
    text = normalize(transcript)
    tokens = list(TOKEN_RE.finditer(text))
    if len(tokens) <= 3:
        command = next((value for _, value, _ in matches(text, COMMANDS)), None)
        if command:
            return DialogueResult(intent="command", command=command, drafts=[], warnings=[])
    if context is None:
        result = extract(transcript, language, beneficiaries, today, explicit_identity=explicit_identity)
        return DialogueResult(**result.model_dump(), intent="record_visit" if result.drafts else "unknown")
    asking = context.asking_field
    if asking == "confirm":
        if next(matches(text, {"no": NO}), None):
            return DialogueResult(intent="confirm_no", correction_field=matching_field(text), drafts=[], warnings=[])
        first_three = text[:tokens[2].end()] if len(tokens) >= 3 else text
        if next(matches(first_three, {"yes": YES}), None):
            return DialogueResult(intent="confirm_yes", drafts=[], warnings=[])
    elif asking == "correction_field":
        field = matching_field(text)
        return DialogueResult(intent="answer", correction_field=field, answered=field is not None, drafts=[], warnings=[])
    elif asking:
        draft = context.draft.model_copy(deep=True)
        answered = apply_answer(text, draft, asking, beneficiaries, today, explicit_identity=explicit_identity)
        return DialogueResult(intent="answer", answered=answered, drafts=[draft], warnings=[])
    return DialogueResult(intent="unknown", drafts=[], warnings=[])
