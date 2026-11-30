from datetime import datetime

from fastapi import APIRouter, Request

from ..config import IST, CloudConfig
from ..db import request_connection

router = APIRouter()


@router.get("/health")
def health(request: Request):
    with request_connection(request) as conn:
        conn.execute("SELECT 1 FROM beneficiaries LIMIT 1").fetchone()
    config = CloudConfig()
    now = datetime.now(IST)
    voice = "sarvam" if config.sarvam_key else "browser"
    return {
        "status": "ok", "app": "namkural", "version": "0.1.0", "db": "ok",
        "keys": {"sarvam": bool(config.sarvam_key), "groq": bool(config.groq_key)},
        "now": now.isoformat(),
        "providers": {"stt": voice, "llm": "groq" if config.groq_enabled else "rules", "tts": voice},
        "sarvam_health": request.app.state.sarvam_health.snapshot(bool(config.sarvam_key)),
        "limits": {"daily_cap": config.cap, "used_today": request.app.state.cloud_limits.used_today(now)},
    }
