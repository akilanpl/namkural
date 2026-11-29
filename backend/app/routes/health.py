import os
from datetime import datetime

from fastapi import APIRouter, Request

from ..config import IST
from ..db import request_connection

router = APIRouter()


@router.get("/health")
def health(request: Request):
    with request_connection(request) as conn:
        conn.execute("SELECT 1 FROM beneficiaries LIMIT 1").fetchone()
    return {
        "status": "ok", "app": "namkural", "version": "0.1.0", "db": "ok",
        "keys": {"sarvam": bool(os.getenv("SARVAM_API_KEY")), "groq": bool(os.getenv("GROQ_API_KEY"))},
        "now": datetime.now(IST).isoformat(),
    }
