from typing import get_args

from ..models import Activity, Category, DangerSign, Place, Service

SYSTEM = "You extract ASHA community health visit details from a transcript that may mix Tamil, Hindi and English (Tanglish, Hinglish). Output JSON only, matching the schema. Rules: 1) Extract only what the speaker actually said. If a field was not said or you are unsure, use null or an empty list. Never guess. 2) For every non-null field, put the exact words from the transcript that support it in `evidence`, copied verbatim. 3) Never compute dates. Copy the spoken date phrase (for example 'next Tuesday', 'வர செவ்வாய்', 'in 2 weeks') into next_visit_phrase or visit_phrase. 4) beneficiary_mention is the name as spoken. Set beneficiary_id only if the mention clearly matches exactly one candidate; otherwise null. 5) Use only the allowed enum values. 6) If several beneficiaries are described, return one item per beneficiary, in order. 7) Do not give medical advice. Always return an empty danger_signs list and null danger_signs evidence; deterministic rules handle these fields."

EVIDENCE_FIELDS = ("beneficiary", "category", "gestation", "activity", "services", "danger_signs",
                   "next_visit", "place", "visit_date")


def object_schema(properties):
    return {"type": "object", "properties": properties, "required": list(properties),
            "additionalProperties": False}


def nullable(schema):
    return {"anyOf": [schema, {"type": "null"}]}


def enum(kind):
    return {"type": "string", "enum": list(get_args(kind))}


def array(items, **constraints):
    return {"type": "array", "items": items, **constraints}


TEXT = nullable({"type": "string"})
SCHEMA = object_schema({"visits": array(object_schema({
    "beneficiary_mention": TEXT,
    "beneficiary_id": nullable({"type": "integer"}),
    "category": nullable(enum(Category)),
    "gestation_or_age_months": nullable({"type": "integer"}),
    "activity": nullable(enum(Activity)),
    "services_given": array(enum(Service)),
    "danger_signs": array(enum(DangerSign)),
    "next_visit_phrase": TEXT,
    "next_visit_place": nullable(enum(Place)),
    "visit_phrase": TEXT,
    "evidence": object_schema({key: TEXT for key in EVIDENCE_FIELDS}),
}), maxItems=5)})
