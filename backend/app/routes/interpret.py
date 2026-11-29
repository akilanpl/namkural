from datetime import datetime

import httpx
from fastapi import APIRouter, Depends, Request, Response

from ..config import IST, CloudConfig, request_clock
from ..confirmation import fingerprint
from ..db import list_beneficiaries, request_connection
from ..dialogue import interpret_turn
from ..models import DialogueContext, InterpretRequest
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
    with request_connection(request) as conn:
        people = list_beneficiaries(conn)
        preview = voice_action(conn, payload.transcript, today, people) if payload.care_actions and payload.context is None else None
    if preview:
        return {"intent": "care_action", "care": preview, "drafts": [], "warnings": [],
                "engine": "rules", "today": today, "command": None, "correction_field": None,
                "answered": False, "llm": meta(fallback_reason="skipped")}
    result = interpret_turn(payload.transcript, payload.language, people, today, payload.context, explicit_identity=payload.explicit_identity)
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
        proposals, llm = await propose(client, request, config, payload.transcript, payload.language)
        if proposals:
            drafts, contributed = merge_structured(result.drafts, proposals, today)
            if contributed:
                result.drafts = drafts
                result.intent = "record_visit"
                result.warnings = [warning for warning in result.warnings if warning != "no_visit_content"]
                engine = "rules+groq"
            else:
                llm["fallback_reason"] = "no_grounded_enrichment"
    result_body = {**result.model_dump(), "engine": engine, "today": today, "llm": llm}
    if result.intent == "confirm_yes":
        confirmation = issue_confirmation(request, payload.context, payload.language, clock)
        if confirmation:
            result_body.update(confirmation)
            if "confirmation_token" in confirmation:
                response.headers["Cache-Control"] = "no-store"
    return result_body
