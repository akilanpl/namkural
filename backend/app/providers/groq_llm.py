import json
from datetime import date
from time import monotonic

from ..config import CloudConfig
from .limits import CloudError, post, require_success, reserve
from .prompts import SCHEMA, SYSTEM

URL = "https://api.groq.com/openai/v1/chat/completions"
WEEKDAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")


def meta(used=False, model=None, latency_ms=None, fallback_reason=None):
    return {"used": used, "model": model, "latency_ms": latency_ms, "fallback_reason": fallback_reason}


async def propose(client, request, config: CloudConfig, transcript: str, language: str,
                  people: list, today: date):
    start = monotonic()
    deadline = start + config.llm_timeout
    model = config.groq_model
    response_format = {"type": "json_schema", "json_schema": {
        "name": "visit_extraction", "strict": True, "schema": SCHEMA,
    }}
    user = json.dumps({"today": today.isoformat(), "weekday": WEEKDAYS[today.weekday()],
                       "language_hint": language, "transcript": transcript, "candidates": [
                           {key: person[key] for key in ("id", "name", "husband_name", "village", "category")}
                           for person in people
                       ]}, ensure_ascii=False)
    for attempt in range(2):
        remaining = deadline - monotonic()
        if remaining <= 0:
            return [], meta(fallback_reason="timeout")
        try:
            reserve(request, config)
        except CloudError as error:
            reason = "cap" if error.code == "cap_reached" else error.code
            return [], meta(fallback_reason=reason)
        response = None
        try:
            response = await post(client, URL, remaining, headers={"Authorization": f"Bearer {config.groq_key}"},
                                  json={"model": model, "temperature": 0, "reasoning_effort": "low",
                                        "max_completion_tokens": 700, "response_format": response_format,
                                        "messages": [{"role": "system", "content": SYSTEM},
                                                     {"role": "user", "content": user}]})
            if attempt == 0 and response.status_code == 400 and "schema" in response.text.lower():
                response_format = {"type": "json_object"}
                continue
            require_success(response)
        except CloudError as error:
            transient = error.code in ("rate_limited", "timeout") or (
                error.code == "upstream_error" and response is not None and response.status_code >= 500
            )
            if attempt == 0 and transient and monotonic() < deadline:
                model = config.groq_fallback_model
                continue
            return [], meta(fallback_reason=error.code)
        try:
            content = response.json()["choices"][0]["message"]["content"]
            visits = json.loads(content)["visits"]
            if not isinstance(visits, list) or not all(isinstance(visit, dict) for visit in visits):
                raise ValueError
        except (ValueError, TypeError, KeyError, IndexError):
            return [], meta(fallback_reason="invalid_json")
        return visits[:5], meta(True, model, int((monotonic() - start) * 1000))
    return [], meta(fallback_reason="upstream_error")
