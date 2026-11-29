from datetime import datetime

from fastapi import APIRouter, Request

from ..config import IST, request_clock
from ..db import list_beneficiaries, request_connection
from ..extractor import extract
from ..models import InterpretRequest

router = APIRouter()


@router.post("/interpret")
def interpret(payload: InterpretRequest, request: Request):
    today, _ = request_clock(datetime.now(IST), payload.today)
    with request_connection(request) as conn:
        people = list_beneficiaries(conn)
    return {**extract(payload.transcript, payload.language, people, today).model_dump(),
            "engine": "rules", "today": today}
