import re
from datetime import date

from ..dates import find_dates
from ..extractor import affirmative_terms, choose_activity, mentions, resolve
from ..lexicon import CATEGORIES, PLACES, SERVICES, matches
from ..models import FOLLOW_UP_ACTIVITIES, VisitDraft
from ..numbers import TOKEN_RE, normalize, parse_number

SCALARS = {"category": ("category", CATEGORIES), "next_visit_place": ("place", PLACES)}


def quote(value, segment: str) -> str:
    if isinstance(value, str):
        value = normalize(value)
        if value and re.search(r"(?<!\w)" + re.escape(value) + r"(?!\w)", segment):
            return value
    return ""


def keywords(text, groups):
    return {value for _, value, _ in matches(text, groups)}


def matched_identity(proposal, evidence, segment, people):
    identity = proposal.get("beneficiary_id")
    mention = quote(proposal.get("beneficiary_mention"), segment)
    phrase = quote(evidence.get("beneficiary"), segment)
    if type(identity) is not int or identity not in people or not mention or not quote(mention, phrase):
        return None
    found = mentions(mention, list(people.values()))
    if not any(identity in group for group in found):
        return None
    resolved, _, _ = resolve(people, found, phrase, None, None)
    return identity if resolved and resolved["id"] == identity else None


def ground(proposal: dict, segment: str, people: dict, today: date, draft: VisitDraft | None):
    segment = normalize(segment)
    evidence = proposal.get("evidence")
    evidence = evidence if isinstance(evidence, dict) else {}
    grounded = {}
    for field, (key, lexicon) in SCALARS.items():
        value = proposal.get(field)
        hits = keywords(quote(evidence.get(key), segment), lexicon)
        if isinstance(value, str) and hits == {value}:
            grounded[field] = value

    service_evidence = quote(evidence.get("services"), segment)
    supported_services = keywords(service_evidence, SERVICES)
    services = proposal.get("services_given")
    if isinstance(services, list):
        grounded["services_given"] = [item for item in SERVICES if item in services and item in supported_services]

    identity = matched_identity(proposal, evidence, segment, people)
    if identity is not None and (draft is None or (
        draft.beneficiary_id is None and not draft.ambiguous.get("beneficiary")
    )):
        grounded["beneficiary_id"] = identity
        grounded["beneficiary_name"] = people[identity]["name"]

    category = (draft.category if draft else None) or grounded.get("category")
    activity_phrase = quote(evidence.get("activity"), segment)
    if activity_phrase:
        activity = choose_activity(activity_phrase, category, keywords(activity_phrase, SERVICES))
        if activity is not None and activity == proposal.get("activity"):
            grounded["activity"] = activity

    low, high = (1, 10) if (category or (people[identity]["category"] if identity else None)) == "pregnant" else (0, 60)
    number_evidence = quote(evidence.get("gestation"), segment)
    numbers = {parse_number(re.sub(r"^(\d+)(?:st|nd|rd|th|வது)$", r"\1", token))
               for token in TOKEN_RE.findall(number_evidence)}
    months = proposal.get("gestation_or_age_months")
    if type(months) is int and low <= months <= high and numbers == {months}:
        grounded["gestation_or_age_months"] = months

    for field, phrase_key, evidence_key, index in (
        ("visit_date", "visit_phrase", "visit_date", 0),
        ("next_visit_date", "next_visit_phrase", "next_visit", 1),
    ):
        phrase = quote(proposal.get(phrase_key), segment)
        cited = quote(evidence.get(evidence_key), segment)
        if phrase and quote(phrase, cited) and not re.search(r"\b\d{4}-\d{2}-\d{2}\b", phrase):
            resolved = find_dates(phrase, today)[index]
            if resolved is not None:
                grounded[field] = resolved
    return grounded


def destination(drafts, proposal, people):
    candidate = proposal.get("beneficiary_id")
    if candidate is not None and type(candidate) is not int:
        return None
    if len(drafts) == 1:
        index = 0
    else:
        matching = [index for index, draft in enumerate(drafts)
                    if candidate is not None and draft.beneficiary_id == candidate]
        if len(matching) != 1:
            return None
        index = matching[0]
    draft = drafts[index]
    if draft.ambiguous.get("beneficiary"):
        return None
    if candidate is not None and draft.beneficiary_id is not None and candidate != draft.beneficiary_id:
        return None
    if len(drafts) > 1 or (draft.beneficiary_id is not None and proposal.get("beneficiary_mention")):
        evidence = proposal.get("evidence")
        if not isinstance(evidence, dict) or matched_identity(
            proposal, evidence, normalize(draft.source_text), people
        ) != draft.beneficiary_id:
            return None
    named = mentions(draft.source_text, list(people.values()))
    if draft.beneficiary_id is not None:
        if any(draft.beneficiary_id not in group for group in named):
            return None
        if len(drafts) > 1 and not named:
            return None
    elif len(named) > 1 and len({frozenset(group) for group in named}) > 1:
        return None
    return index


def merge(drafts: list[VisitDraft], proposals: list[dict], transcript: str, beneficiaries: list,
          today: date, *, allow_identity: bool = True) -> tuple[list[VisitDraft], bool]:
    merged = [draft.model_copy(deep=True) for draft in drafts]
    people = {person["id"]: person for person in beneficiaries}
    used = set()
    contributed = False
    # With no rules drafts there is no way to attribute several proposals to separate visits.
    if not drafts and len(proposals) > 1:
        return merged, False
    for proposal in proposals[:5]:
        target = destination(drafts, proposal, people) if drafts else 0
        if target is None or target in used:
            continue
        draft = merged[target] if drafts else None
        source = draft.source_text if draft else transcript
        values = ground(proposal, source, people, today, draft)
        if not allow_identity:
            text = normalize(source)
            allowed_services = affirmative_terms(text, SERVICES, True)
            category = draft.category if draft else None
            if values.get("category") not in affirmative_terms(text, CATEGORIES, True):
                values.pop("category", None)
            if values.get("activity") != choose_activity(text, category or values.get("category"), allowed_services, strict=True):
                values.pop("activity", None)
            if "services_given" in values:
                values["services_given"] = [service for service in values["services_given"] if service in allowed_services]
            values.pop("beneficiary_id", None)
            values.pop("beneficiary_name", None)
        if not any(value is not None and value != [] for value in values.values()):
            continue
        if draft is None:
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
            if field == "services_given":
                if not value or current:
                    continue
            elif current is not None:
                continue
            setattr(draft, field, value)
            draft.field_confidence[field] = 0.6
            contributed = True

        draft.missing = [key for key, value in (("beneficiary", draft.beneficiary_id),
                         ("category", draft.category), ("activity", draft.activity)) if value is None]
        if draft.activity in FOLLOW_UP_ACTIVITIES and draft.next_visit_date is None:
            draft.missing.append("next_visit_date")
    return merged, contributed
