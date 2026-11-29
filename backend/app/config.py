import os
from datetime import date, datetime
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")


def enabled(name: str) -> bool:
    return os.getenv(name, "").lower() == "true"


def request_clock(
    clock: datetime, today: date | None = None, now: datetime | None = None
) -> tuple[date, datetime]:
    if not enabled("ALLOW_TIME_OVERRIDE"):
        return clock.date(), clock
    if now is not None:
        clock = now.replace(tzinfo=IST) if now.tzinfo is None else now.astimezone(IST)
    elif today is not None:
        clock = datetime.combine(today, clock.time(), IST)
    return today or clock.date(), clock


class CloudConfig:
    def __init__(self):
        self.sarvam_key = os.getenv("SARVAM_API_KEY", "")
        self.groq_key = os.getenv("GROQ_API_KEY", "")
        self.groq_model = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
        self.llm_provider = os.getenv("LLM_PROVIDER", "rules").strip().lower()
        self.groq_enabled = self.llm_provider == "groq" and bool(self.groq_key)
        self.stt_model = os.getenv("SARVAM_STT_MODEL", "saaras:v4")
        self.tts_model = os.getenv("SARVAM_TTS_MODEL", "bulbul:v3")
        self.speaker = os.getenv("SARVAM_TTS_SPEAKER", "ishita")
        self.pace = float(os.getenv("SARVAM_TTS_PACE", "0.95"))
        self.rate = int(os.getenv("CLOUD_RATE_PER_MIN", "30"))
        self.cap = int(os.getenv("CLOUD_DAILY_CAP", "400"))
        self.stt_timeout = float(os.getenv("STT_TIMEOUT_S", "15"))
        self.tts_timeout = float(os.getenv("TTS_TIMEOUT_S", "15"))
        try:
            timeout = float(os.getenv("GROQ_TIMEOUT_SECONDS", os.getenv("LLM_TIMEOUT_S", "6")))
        except ValueError:
            timeout = 6
        self.llm_timeout = timeout if 0 < timeout <= 25 else 6


LOCALES = {"ta": "ta-IN", "hi": "hi-IN", "en": "en-IN"}
