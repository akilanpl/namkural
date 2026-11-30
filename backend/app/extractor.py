import re
from collections import defaultdict
from datetime import date
from typing import get_args

from rapidfuzz import fuzz

from .dates import find_dates
from .lexicon import (
    ACTIVITIES, CATEGORIES, DANGERS, NATIVE, NEGATION, PLACES, SERVICES,
    SPLITTERS, matches,
)
from .models import FOLLOW_UP_ACTIVITIES, Candidate, FieldEvidence, ExtractResult, Service, VisitDraft
from .numbers import BOUNDARY_LEFT, BOUNDARY_RIGHT, TOKEN_RE, normalize, quantities

VACCINES = {"bcg", "opv", "pentavalent", "mr_vaccine"}
ANC_SERVICES = {"iron_tablet", "folic_acid", "calcium", "tt_injection", "bp_check", "weight_check"}
CLAUSE_BREAK = re.compile(
    r"[.!?।;]|" + "|".join(
        f"{BOUNDARY_LEFT}{re.escape(word)}{BOUNDARY_RIGHT}" for word in SPLITTERS.split("|")
    ),
    re.IGNORECASE,
)
PUNCTUATION = set(".!?।;")


def token_score(token: str, alias: str) -> float:
    if token == alias or (NATIVE.search(token) and len(alias) >= 3 and token.startswith(alias)):
        return 1.0
    if len(token) >= 5 and token.isascii() and token.isalpha() and alias.isascii():
        score = fuzz.ratio(token, alias)
        if score >= 90:
            return 0.9
        if score >= 80:
            return 0.8
    return 0.0


TAMIL_NAME_SUFFIXES = frozenset(("ஓட", "வோட", "யோட", "ோட", "உடன்", "வுடன்", "யுடன்",
    "உடைய", "வுடைய", "யுடைய", "க்கு", "வுக்கு", "யுக்கு", "க்கிட்ட", "விடம்", "யிடம்"))


def identity_score(token: str, alias: str) -> float:
    if token.startswith(alias) and token[len(alias):] in TAMIL_NAME_SUFFIXES:
        return 1.0
    if re.search(r"[\u0b80-\u0bff]", alias):
        return float(token == alias)
    return token_score(token, alias)


def alias_score(tokens: list[str], start: int, words: list[str], *, explicit=False) -> float:
    if not words or len(tokens) - start < len(words):
        return 0.0
    score = identity_score if explicit else token_score
    return min(score(tokens[start + offset], word) for offset, word in enumerate(words))


def best_matches(tokens: list[str], aliases: list[str]) -> float:
    words = [TOKEN_RE.findall(normalize(alias)) for alias in aliases]
    return max(
        (alias_score(tokens, start, alias) for start in range(len(tokens)) for alias in words),
        default=0.0,
    )


def identity_tokens(text: str) -> list[str]:
    text = re.sub(r"(?<=[a-z])(?:['’]|-)(?:ku|kku|ukku)\b", " ", normalize(text))
    return TOKEN_RE.findall(text)


def spoken_mention(text: str, people: list, found: list) -> str | None:
    ids = {identifier for group in found for identifier in group}
    tokens = identity_tokens(text)
    original = TOKEN_RE.findall(re.sub(r"(?<=[a-z])(?:['’]|-)(?:ku|kku|ukku)\b", " ", text, flags=re.I))
    for person in people:
        if person["id"] in ids:
            for name in sorted([person["name"], *person["aliases"]], key=len, reverse=True):
                words = identity_tokens(name)
                for start in range(len(tokens)):
                    if alias_score(tokens, start, words, explicit=True) >= 0.8:
                        matched = tokens[start:start + len(words)]
                        surface = original[start:start + len(words)]
                        return " ".join(surface if [normalize(word) for word in surface] == matched else matched)
    match = re.search(r"\b(?:visited|met)\s+([^\W\d_]+)", text, re.IGNORECASE)
    if match and normalize(match[1]) not in {"her", "him", "their", "the", "a", "today", "yesterday"}:
        return match[1]
    match = re.search(r"([\u0b80-\u0bff]+?)(?:வோட|யோட|வுடன்|யுடன்|வுடைய|யுடைய|ஓட)\s+(?:வீட்ட[ுி][^\s]*|home\s+visit)", text, re.I)
    if match:
        return match[1]
    for pattern in (
        r"\b([a-z][a-z]+)(?:-?(?:வோட|யோட|வுடன்|யுடன்|வுடைய|யுடைய))?\s+வீட்ட[ுி][^\s]*",
        r"\b([a-z][a-z]+)-(?:க்கு|வுக்கு|யுக்கு)\s+(?=[0-9]|pregnan)",
        r"\b([a-z][a-z]+)(?:-|\s+)ke\s+ghar\s+visit\b",
        r"([a-z][a-z]+|[\u0904-\u0963]+)\s+के\s+घर\s+(?:visit\b|गया|गई)",
    ):
        hit = re.search(pattern, text, re.I)
        if hit and hit[1].casefold() not in {"her", "his", "their", "my", "the", "today", "visited", "innaiku"}:
            return hit[1]
    return None


def mentions(text: str, beneficiaries: list, *, prefer_full_alias: bool = False) -> list[dict[int, float]]:
    tokens = identity_tokens(text) if prefer_full_alias else TOKEN_RE.findall(normalize(text))
    aliases = [
        (person["id"], [TOKEN_RE.findall(normalize(name))
                        for name in [person["name"], *person["aliases"]]])
        for person in beneficiaries
    ]
    groups = []
    for start in range(len(tokens)):
        scores = {}
        exact_long = set()
        for person_id, names in aliases:
            matches_at_start = [(alias_score(tokens, start, name, explicit=prefer_full_alias), len(name)) for name in names]
            score = max((score for score, _ in matches_at_start), default=0.0)
            if prefer_full_alias and any(score == 1 and length > 1 for score, length in matches_at_start):
                exact_long.add(person_id)
            if score:
                scores[person_id] = score
        if scores:
            groups.append({key: score for key, score in scores.items() if not exact_long or key in exact_long})
    return groups


def segments(transcript: str, beneficiaries: list, all_mentions: list, *, prefer_full_alias: bool = False) -> list[tuple[str, list]]:
    if len({frozenset(mention) for mention in all_mentions}) < 2:
        return [(transcript, all_mentions)]

    # Keep source slices of the original input, including punctuation and casing.
    pieces = []
    start = 0
    for match in CLAUSE_BREAK.finditer(transcript):
        end = match.end() if match[0] in PUNCTUATION else match.start()
        pieces.append((start, end))
        start = end
    pieces.append((start, len(transcript)))

    ordered = {}
    previous_keys = []
    leading = []
    for span in pieces:
        start, end = span
        if start == end:
            continue
        found = mentions(transcript[start:end], beneficiaries, prefer_full_alias=prefer_full_alias)
        if not found:
            if previous_keys:
                for key in previous_keys:
                    ordered[key][0].append(span)
            else:
                leading.append(span)
            continue
        keys = dict.fromkeys(frozenset(item) for item in found)
        for key in keys:
            chunks, scores = ordered.setdefault(key, ([], []))
            chunks.extend(leading)
            chunks.append(span)
            scores.extend(item for item in found if frozenset(item) == key)
        leading.clear()
        previous_keys = list(keys)
    result = []
    for chunks, scores in ordered.values():
        source = ""
        last = None
        for start, end in chunks:
            if last is not None and last != start:
                source += " "
            source += transcript[start:end]
            last = end
        result.append((source, scores))
    return result


def relationship_match(tokens: list[str], person: dict) -> bool:
    names = [person["name"], *person["aliases"]]
    partners = [person["husband_name"], *person["husband_aliases"]]
    phrases = []
    for name in names:
        for partner in filter(None, partners):
            phrases.extend((f"{name} wife of {partner}", f"{partner} wife {name}",
                            f"{name} {partner}-oda manaivi", f"{name} {partner} oda manaivi",
                            f"{name} {partner} மனைவி", f"{name} {partner} மனைவியா",
                            f"{partner} மனைவி {name}"))
    return best_matches(tokens, phrases) == 1.0


def resolve(people: dict, found: list, text: str, category: str | None, months: int | None,
            explicit_identity: bool = False):
    scores = defaultdict(float)
    for group in found:
        for person_id, score in group.items():
            scores[person_id] = max(scores[person_id], score)

    candidates = [person for person_id, person in people.items() if person_id in scores]
    if not candidates:
        return None, None, {}
    tokens = identity_tokens(text) if explicit_identity else TOKEN_RE.findall(text)
    initial_count = len(candidates)
    if explicit_identity:
        relationships = [person for person in candidates if relationship_match(tokens, person)]
        if relationships:
            candidates = relationships
        else:
            strongest = max(scores.values())
            exact_aliases = [person for person in candidates if scores[person["id"]] == strongest
                             and any(" " in alias and best_matches(tokens, [alias]) == 1
                                     for alias in [person["name"], *person["aliases"]])]
            if exact_aliases:
                candidates = exact_aliases
            elif strongest - min(scores.values()) >= 0.19:
                candidates = [person for person in candidates if scores[person["id"]] == strongest]
        if len(candidates) == 1 and (relationships or scores[candidates[0]["id"]] >= 0.9):
            person = candidates[0]
            return person, scores[person["id"]], {}
        return None, None, {"beneficiary": [Candidate.model_validate(person) for person in candidates]}

    for applicable, predicate in (
        (category is not None, lambda person: person["category"] == category),
        (months is not None, lambda person: person["gestation_or_age_months"] is not None),
        (True, lambda person: best_matches(tokens, [
            alias for alias in [person["husband_name"], *person["husband_aliases"]] if alias
        ])),
        (True, lambda person: person["village"] and best_matches(tokens, [person["village"]])),
    ):
        if applicable:
            candidates = [person for person in candidates if predicate(person)] or candidates
    if len(candidates) == 1:
        person = candidates[0]
        return person, 0.7 if initial_count > 1 else scores[person["id"]], {}
    return None, None, {"beneficiary": [Candidate.model_validate(person) for person in candidates]}


def danger_signs(text: str, category: str | None) -> list[str]:
    found = set()
    for match, sign, _ in matches(text, DANGERS):
        if sign == "newborn_fever" and category != "newborn":
            continue
        # A sign's internal wording is evidence, including "baby is not moving".
        # Check external negation only, within the current punctuation-delimited clause.
        prefix = re.split(r"[,.!?।;]", text[:match.start()])[-1]
        before = TOKEN_RE.findall(re.split(r"\b(?:but|however|except)\b", prefix)[-1])
        # Native keywords may have a suffix attached to the same token.
        tail = re.sub(r"^[^\s,.!?।;]*", "", text[match.end():])
        suffix = re.split(r"[,.!?।;]|\b(?:and|or|but|however|except)\b", tail)[0]
        after = TOKEN_RE.findall(suffix)[:2]
        coordinated = re.search(r"\b(?:no|without|denies)\s+\w+(?:\s+\w+){0,2}\s+or\s*$", prefix)
        if NEGATION.intersection(before[-2:] + after) or coordinated:
            continue
        found.add(sign)
    return [sign for sign in DANGERS if sign in found]


ADVICE = re.compile(r"\b(?:remind(?:er|ed)?|explain(?:ed)?|counsell?ing|counsell?ed)\b|ஆலோசனை|நினைவூட்ட|समझाया|सलाह", re.I)


PLANNED_SERVICE = re.compile(
    r"\b(?:need(?:s)? to|should|will|planned|scheduled)\b|பண்ணனும்|பண்ணணும்|செய்ய வேண்டும்",
    re.I,
)


def affirmative_terms(text: str, vocabulary: dict, strict: bool) -> set[str]:
    selected = set()
    for match, value, _ in matches(text, vocabulary):
        if strict:
            prefix = re.split(r"[,.!?।;]|\b(?:but|however)\b", text[:match.start()])[-1]
            suffix = re.split(r"[,.!?।;]|\b(?:and|or|but|however)\b", text[match.end():])[0]
            before = TOKEN_RE.findall(prefix)[-3:]
            after = TOKEN_RE.findall(suffix)[:3]
            if NEGATION.intersection(before + after):
                continue
            if vocabulary is SERVICES and (ADVICE.search(prefix + " " + suffix)
                                           or PLANNED_SERVICE.search(prefix + " " + suffix)):
                continue
            # A status report is not evidence that the worker performed a BP check.
            if vocabulary is SERVICES and value == "bp_check" and re.match(
                r"\s*(?:is\s+)?normal\b|\s*சாதாரண", suffix, re.I
            ):
                continue
        selected.add(value)
    return selected


def choose_activity(text: str, category: str | None, services: set[str], *, strict: bool = False) -> str | None:
    explicit = affirmative_terms(text, ACTIVITIES, strict)
    if strict and "follow_up" in explicit:
        followup = {"follow_up": ACTIVITIES["follow_up"]}
        if not any(
            not re.search(r"\b(?:next|adutha|coming|scheduled|upcoming|planned|requested|cancelled|canceled)\b|அடுத்த|வரும்",
                          re.split(r"[,.!?;]|\band\b", text[:match.start()])[-1])
            and not re.search(r"\b(?:appointment|scheduled|planned|requested|cancelled|canceled|pending|will be)\b",
                              re.split(r"[,.!?;]|\band\b", text[match.end():])[0])
            for match, _, _ in matches(text, followup)
        ):
            explicit.discard("follow_up")
    if strict and "immunisation" in explicit and any(
        re.search(r"\b(?:vaccination|immunisation|immunization|vaccine)\s+schedule\b", clause)
        and ADVICE.search(clause)
        for clause in re.split(r"[.!?;]", text)
    ):
        return "counselling"
    if "counselling" in explicit:
        return "counselling"
    if services & VACCINES:
        explicit.add("immunisation")
    if category == "pregnant" and services & ANC_SERVICES:
        explicit.add("anc_visit")
    for activity in ACTIVITIES:
        if activity in explicit:
            return activity
    if category == "tb" and "tb_medicine" in services:
        return "follow_up"
    return None


def extract(transcript: str, language: str, beneficiaries: list, today: date, *, explicit_identity: bool = False) -> ExtractResult:
    if not normalize(transcript):
        return ExtractResult(drafts=[], warnings=["empty_transcript"])

    people = {person["id"]: person for person in beneficiaries}
    drafts = []
    warnings = []
    all_mentions = mentions(transcript, beneficiaries, prefer_full_alias=explicit_identity)
    for source, found in segments(transcript, beneficiaries, all_mentions, prefer_full_alias=explicit_identity):
        text = normalize(source)
        values = affirmative_terms(text, CATEGORIES, explicit_identity)
        category = next((category for category in CATEGORIES if category in values), None)
        explicit_category = category is not None
        months_values = [value for _, value, unit in quantities(text) if unit == "month" and value <= 60]
        months = months_values[0] if months_values else None
        conflict = explicit_identity and len(set(months_values)) > 1
        if len(set(months_values)) > 1 and "multiple_month_values" not in warnings:
            warnings.append("multiple_month_values")
        if conflict:
            months = None

        person, name_confidence, ambiguous = resolve(people, found, text, category, months, explicit_identity)
        if person and category is None:
            category = person["category"]
        services = affirmative_terms(text, SERVICES, explicit_identity)
        activity = choose_activity(text, category, services, strict=explicit_identity)
        dangers = danger_signs(text, category)
        visit_date, next_date = find_dates(text, today)
        mention = spoken_mention(source, beneficiaries, found) if explicit_identity else None
        if not any((found, mention, category, months is not None, activity, services, dangers, visit_date, next_date)):
            continue
        places = list(matches(text, PLACES))
        fields = {
            "beneficiary_id": person["id"] if person else None,
            "beneficiary_name": person["name"] if person else None,
            "category": category,
            "gestation_or_age_months": months,
            "activity": activity,
            "services_given": [service for service in get_args(Service) if service in services],
            "danger_signs": dangers,
            "visit_date": visit_date or today,
            "next_visit_date": next_date,
            "next_visit_place": places[-1][1] if places else None,
        }
        confidence = {field: 1.0 for field, value in fields.items() if value is not None}
        if person:
            confidence.update(beneficiary_id=name_confidence, beneficiary_name=name_confidence)
        if category and not explicit_category:
            confidence["category"] = 0.7
        missing = [
            field for field, value in (
                ("beneficiary", fields["beneficiary_id"]), ("category", category), ("activity", activity)
            ) if value is None
        ]
        if activity in FOLLOW_UP_ACTIVITIES and next_date is None:
            missing.append("next_visit_date")
        if conflict:
            missing.append("gestation_or_age_months")
        evidence = {}
        if explicit_identity:
            if mention:
                evidence["beneficiary"] = FieldEvidence(text=mention, kind="normalized")
            for field, lexicon in (("category", CATEGORIES), ("activity", ACTIVITIES), ("next_visit_place", PLACES)):
                hit = next((match.group() for match, value, _ in matches(text, lexicon) if value == fields[field]), None)
                if hit and fields[field] is not None:
                    evidence[field] = FieldEvidence(text=hit, kind="normalized")
            if months is not None:
                hit = next(match.group() for match, value, unit in quantities(text) if unit == "month" and value == months)
                evidence["gestation_or_age_months"] = FieldEvidence(text=hit, kind="normalized")
            if next_date is not None:
                for clause in re.split(r"[.!?;]", source):
                    if find_dates(normalize(clause), today)[1] == next_date:
                        evidence["next_visit_date"] = FieldEvidence(text=clause.strip(), kind="normalized")
                        break
        provenance = dict.fromkeys(confidence, "rules")
        if category and not explicit_category:
            provenance["category"] = "register"
        if mention:
            provenance["beneficiary"] = "rules"
        drafts.append(VisitDraft(
            **fields, field_confidence=confidence, missing=missing, ambiguous=ambiguous, source_text=source, beneficiary_mention=mention, field_evidence=evidence, field_provenance=provenance,
            field_conflicts=["gestation_or_age_months"] if conflict else []
        ))
    if not drafts:
        warnings.append("no_visit_content")
    return ExtractResult(drafts=drafts, warnings=warnings)
