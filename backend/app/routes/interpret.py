from datetime import datetime
import re

import httpx
from fastapi import APIRouter, Depends, Request, Response

from ..config import IST, CloudConfig, request_clock
from ..confirmation import fingerprint
from ..db import list_beneficiaries, request_connection
from ..dialogue import interpret_turn
from ..models import DialogueContext, InterpretRequest, VisitDraft
from .visits import resolve_visit, validate
from .care import voice_action
from ..numbers import normalize
from ..providers.groq_llm import meta, propose
from ..providers.grounding import merge_structured
from ..providers.limits import outbound_client

router = APIRouter()


def issue_confirmation(request: Request, context: DialogueContext | None, language: str, clock: datetime):
    if context is None or context.asking_field != "confirm" or context.final_visit is None:
        return None
    draft, payload = context.draft, context.final_visit
    if draft.missing or draft.field_conflicts or draft.ambiguous.get("beneficiary") or payload.confirmation_token is not None:
        return None
    today, _ = request_clock(clock, payload.today, payload.now)
    visit_date = payload.visit_date or today
    with request_connection(request) as conn:
        existing, category = resolve_visit(conn, payload)
    missing, invalid = validate(payload, existing, today, visit_date, category)
    if missing or invalid:
        return {"confirmation_error": {"code": "validation_failed", "missing": missing, "invalid": invalid}}
    if draft.category is None or draft.activity is None:
        return None
    if payload.create_beneficiary is not None:
        if not draft.beneficiary_name or draft.beneficiary_name != payload.create_beneficiary.name:
            return None
    elif existing is None or draft.beneficiary_name != existing["name"]:
        return None
    if (
        draft.beneficiary_id != payload.beneficiary_id
        or (draft.visit_date, draft.category) != (visit_date, category)
        or (payload.language is not None and payload.language != language)
        or (payload.transcript or "") != draft.source_text
        or any(getattr(draft, field) != getattr(payload, field) for field in (
            "activity", "services_given", "danger_signs", "gestation_or_age_months",
            "next_visit_date", "next_visit_place",
        ))
    ):
        return None
    return {"confirmation_token": request.app.state.confirmations.issue(fingerprint(payload, visit_date, category))}


@router.post("/interpret")
async def interpret(payload: InterpretRequest, request: Request, response: Response,
                    client: httpx.AsyncClient = Depends(outbound_client)):
    clock = datetime.now(IST)
    today, _ = request_clock(clock, payload.today)
    transcript = payload.transcript
    segments = [transcript]
    if payload.care_actions and payload.context is None:
        segments = re.split(
            r"(?:;|[.!]\s+)(?:\s*also\b\s*|\s*தனியாக\s*)"
            r"|(?<=[.!])\s+(?=(?:next\s+\w+|tomorrow|நாளை)[^.!?;]*\b(?:remind|reminder|schedule)\b)",
            transcript, flags=re.IGNORECASE,
        )
    with request_connection(request) as conn:
        people = list_beneficiaries(conn)
        primary = segments[0]
        result = interpret_turn(primary, payload.language, people, today, payload.context, explicit_identity=payload.explicit_identity)
        care = []
        if payload.care_actions and payload.context is None:
            for index, segment in enumerate(segments):
                preview = voice_action(conn, segment, today, people)
                if not preview:
                    # An explicit separator is only consumed for recognized care commands.
                    if index:
                        primary += ". " + segment
                    continue
                substantive = index == 0 and any(
                    (d.category and d.field_provenance.get("category") != "register")
                    or d.gestation_or_age_months is not None or d.danger_signs
                    for d in result.drafts
                )
                if not substantive:
                    action = preview["action"]
                    linked = index > 0 and action["kind"] == "followup_create" and any(
                        d.beneficiary_id is not None and d.beneficiary_id == action["beneficiary_id"]
                        and d.next_visit_date is not None and d.next_visit_date.isoformat() == action["due"]
                        and d.next_visit_place == action["place"]
                        for d in result.drafts
                    )
                    if not linked:
                        care.append(preview)
                    if index == 0:
                        primary = ""
            if primary != segments[0]:
                result = interpret_turn(primary, payload.language, people, today, explicit_identity=payload.explicit_identity)
    if (payload.care_actions and payload.context is None and not care
            and re.search(r"\bfollow[ -]?up\s+update\b|தொடர் வருகையை புதுப்பி", normalize(transcript))
            and not any((d.category and d.field_provenance.get("category") != "register")
                        or d.danger_signs or d.services_given for d in result.drafts)):
        return {"intent": "unknown", "drafts": [], "warnings": ["care_intent_unclear"],
                "engine": "rules", "today": today, "command": None, "correction_field": None,
                "answered": False, "llm": meta(fallback_reason="skipped")}
    if care and not result.drafts:
        return {"intent": "care_action", "care": care[0], "care_queue": care, "drafts": [], "warnings": [],
                "engine": "rules", "today": today, "command": None, "correction_field": None,
                "answered": False, "llm": meta(fallback_reason="skipped")}
    if payload.context is None and payload.explicit_identity and result.intent == "unknown" and re.search(
        r"\b(?:household|visit(?:ed)?|beneficiary|symptoms?|services?)\b|வருகை|பயனாளி|வீட்டுக்கு|मुलाक़ात|लाभार्थी",
        normalize(primary),
    ):
        result.drafts = [VisitDraft(visit_date=today, source_text=primary, beneficiary_id=None, beneficiary_name=None,
            category=None, activity=None, gestation_or_age_months=None, services_given=[], danger_signs=[],
            next_visit_date=None, next_visit_place=None,
            field_confidence={}, missing=["beneficiary", "category", "activity"], ambiguous={})]
        result.intent = "record_visit"
    if payload.context is None and payload.transcript_corrected:
        for draft in result.drafts:
            draft.field_provenance = dict.fromkeys(draft.field_provenance, "user_corrected")
    config = CloudConfig()
    engine = "rules"
    if payload.context is not None or not normalize(payload.transcript) or result.intent == "command":
        llm = meta(fallback_reason="skipped")
    elif not config.groq_key:
        llm = meta(fallback_reason="no_key")
    elif not config.groq_enabled:
        llm = meta(fallback_reason="rules_selected")
    else:
        proposals, llm = await propose(client, request, config, primary, payload.language)
        if proposals:
            drafts, contributed = merge_structured(result.drafts, proposals, today)
            if contributed:
                result.drafts = drafts
                result.intent = "record_visit"
                result.warnings = [warning for warning in result.warnings if warning != "no_visit_content"]
                engine = "rules+groq"
            else:
                llm["fallback_reason"] = "no_grounded_enrichment"
    if care and len(result.drafts) == 1:
        result.drafts[0].source_text = transcript
    result_body = {**result.model_dump(), "engine": engine, "today": today, "llm": llm}
    if care:
        result_body["care_queue"] = care
    if result.intent == "confirm_yes":
        confirmation = issue_confirmation(request, payload.context, payload.language, clock)
        if confirmation:
            result_body.update(confirmation)
            if "confirmation_token" in confirmation:
                response.headers["Cache-Control"] = "no-store"
    return result_body
