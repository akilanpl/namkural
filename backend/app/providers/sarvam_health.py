import asyncio
from datetime import datetime
from threading import Lock

from ..config import IST
from .limits import CloudError
from .limits import reserve


class SarvamHealth:
    def __init__(self):
        self._lock = Lock()
        self._observed = {}

    def record(self, kind, error=None):
        with self._lock:
            previous = self._observed.get(kind, {})
            self._observed[kind] = {
                "last_success": datetime.now(IST).isoformat() if error is None else previous.get("last_success"),
                "failure": error.code if error else None,
                "http_status": error.upstream_status if error else 200,
                "retryable": error.retryable if error else False,
            }

    def snapshot(self, configured):
        with self._lock:
            return {
                kind: {"configured": configured, "ready": (
                    not bool(observed.get("failure")) if configured and observed else None
                ), **observed}
                for kind in ("stt", "tts")
                for observed in (self._observed.get(kind, {}),)
            }


async def observe(request, config, kind, operation, *, retry=True):
    history = request.app.state.sarvam_health
    for attempt in range(2 if retry else 1):
        reserve(request, config)
        try:
            value = await operation()
        except CloudError as error:
            if error.code not in {"invalid_upload", "request_rejected"}:
                history.record(kind, error)
            if attempt == 0 and retry and error.retryable and error.code != "rate_limited":
                await asyncio.sleep(0.15)
                continue
            raise
        history.record(kind)
        return value
