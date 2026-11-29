from datetime import datetime

import httpx
from fastapi import APIRouter, Depends, Request

from ..config import IST, CloudConfig, request_clock
from ..db import list_beneficiaries, request_connection
from ..dialogue import interpret_turn
from ..models import InterpretRequest
from ..numbers import normalize
from ..providers.groq_llm import meta, propose
from ..providers.grounding import merge
from ..providers.limits import outbound_client

router = APIRouter()


@router.post("/interpret")
async def interpret(payload: InterpretRequest, request: Request,
                    client: httpx.AsyncClient = Depends(outbound_client)):
    today, _ = request_clock(datetime.now(IST), payload.today)
    with request_connection(request) as conn:
        people = list_beneficiaries(conn)
    result = interpret_turn(payload.transcript, payload.language, people, today, payload.context)
    config = CloudConfig()
    engine = "rules"
    if payload.context is not None or not normalize(payload.transcript) or result.intent == "command":
        llm = meta(fallback_reason="skipped")
    elif not config.groq_key:
        llm = meta(fallback_reason="no_key")
    else:
        proposals, llm = await propose(client, request, config, payload.transcript, payload.language, people, today)
        if proposals:
            drafts, contributed = merge(result.drafts, proposals, payload.transcript, people, today)
            if contributed:
                result.drafts = drafts
                result.intent = "record_visit"
                result.warnings = [warning for warning in result.warnings if warning != "no_visit_content"]
                engine = "rules+groq"
    return {**result.model_dump(), "engine": engine, "today": today, "llm": llm}
