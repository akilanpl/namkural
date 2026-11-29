import json
from time import monotonic

from pydantic import ValidationError

from ..config import CloudConfig
from .limits import CloudError, post, reserve
from .prompts import SCHEMA, SYSTEM, VisitExtractionV1

STRICT_MODELS = {"openai/gpt-oss-120b", "openai/gpt-oss-20b"}
URL = "https://api.groq.com/openai/v1/chat/completions"


def meta(used=False, model=None, latency_ms=None, fallback_reason=None):
    return {"used": used, "model": model, "latency_ms": latency_ms, "fallback_reason": fallback_reason}


async def propose(client, request, config: CloudConfig, transcript: str, language: str):
    start = monotonic()
    model = config.groq_model
    if model not in STRICT_MODELS:
        return [], meta(fallback_reason="unsupported_model")
    http_status = None

    def metadata(reason=None, used=False):
        return {**meta(used, model, int((monotonic() - start) * 1000), reason), "http_status": http_status}

    try:
        reserve(request, config)
        response = await post(client, URL, config.llm_timeout,
                              headers={"Authorization": f"Bearer {config.groq_key}"},
                              json={"model": model, "temperature": 0, "reasoning_effort": "low",
                                    "max_completion_tokens": 1200,
                                    "response_format": {"type": "json_schema", "json_schema": {
                                        "name": "visit_extraction_v1", "strict": True, "schema": SCHEMA,
                                    }},
                                    "messages": [{"role": "system", "content": SYSTEM},
                                                 {"role": "user", "content": json.dumps({
                                                     "language_hint": language, "transcript": transcript,
                                                 }, ensure_ascii=False)}]})
    except CloudError as error:
        reason = {"cap_reached": "cap", "upstream_error": "network"}.get(error.code, error.code)
        return [], metadata(reason)

    http_status = response.status_code
    if not response.is_success:
        reason = {400: "request_rejected", 401: "authentication", 403: "authentication",
                  404: "model_unavailable", 429: "rate_limited"}.get(response.status_code, "upstream_error")
        return [], metadata(reason)
    try:
        choice = response.json()["choices"][0]
        if choice.get("finish_reason") not in (None, "stop"):
            return [], metadata("incomplete")
        candidate = VisitExtractionV1.model_validate_json(choice["message"]["content"])
    except ValidationError:
        return [], metadata("invalid_schema")
    except (ValueError, TypeError, KeyError, IndexError, AttributeError):
        return [], metadata("invalid_json")

    if not 0 < len(candidate.visits) <= 5:
        return [], metadata("empty_or_oversized")
    return [visit.model_dump() for visit in candidate.visits], metadata(used=True)
