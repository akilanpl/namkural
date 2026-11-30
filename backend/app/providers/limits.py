import asyncio
from datetime import datetime
from threading import Lock
from time import monotonic

import httpx
from fastapi import Request
from fastapi.responses import JSONResponse

from ..config import IST, CloudConfig


class CloudError(Exception):
    def __init__(self, code: str, status: int, *, upstream_status=None, retryable=False, retry_after=None):
        self.code = code
        self.status = status
        self.upstream_status = upstream_status
        self.retryable = retryable
        self.retry_after = retry_after


def error_response(error: CloudError):
    return JSONResponse({"error": {"code": error.code}}, status_code=error.status,
                        headers={"Retry-After": error.retry_after} if error.retry_after else None)


async def outbound_client(request: Request) -> httpx.AsyncClient:
    return request.app.state.outbound_client


class CloudLimits:
    def __init__(self):
        self._lock = Lock()
        self._day = None
        self._used = 0
        self._buckets: dict[str, tuple[float, float]] = {}

    def _reset(self, now: datetime):
        if self._day != now.date():
            self._day = now.date()
            self._used = 0

    def used_today(self, now: datetime) -> int:
        with self._lock:
            self._reset(now)
            return self._used

    def take(self, host: str, config: CloudConfig, now: datetime, tick: float):
        with self._lock:
            self._reset(now)
            if self._used >= config.cap:
                raise CloudError("cap_reached", 429)
            tokens, last = self._buckets.get(host, (float(config.rate), tick))
            tokens = min(config.rate, tokens + (tick - last) * config.rate / 60)
            if tokens < 1:
                raise CloudError("rate_limited", 429)
            self._buckets[host] = (tokens - 1, tick)
            self._used += 1
            if len(self._buckets) > 1024:
                self._buckets = {key: bucket for key, bucket in self._buckets.items() if tick - bucket[1] < 60}


def reserve(request: Request, config: CloudConfig):
    forwarded = request.headers.get("x-forwarded-for", "").partition(",")[0].strip()
    peer = request.client.host if request.client else ""
    request.app.state.cloud_limits.take(forwarded or peer, config, datetime.now(IST), monotonic())


async def post(client: httpx.AsyncClient, url: str, timeout: float, **kwargs) -> httpx.Response:
    try:
        async with asyncio.timeout(timeout):
            return await client.post(url, timeout=timeout, **kwargs)
    except (TimeoutError, httpx.TimeoutException):
        raise CloudError("timeout", 504) from None
    except httpx.HTTPError:
        raise CloudError("upstream_error", 502) from None


def require_success(response: httpx.Response):
    if response.status_code == 429:
        raise CloudError("rate_limited", 429)
    if not response.is_success:
        raise CloudError("upstream_error", 502)

async def sarvam_post(client, url, timeout, **kwargs):
    try:
        response = await post(client, url, timeout, **kwargs)
    except CloudError as error:
        error.retryable = True
        raise
    status = response.status_code
    if status in (401, 403):
        raise CloudError("authentication", status, upstream_status=status)
    if status == 429:
        guidance = response.headers.get("Retry-After", "")
        raise CloudError("rate_limited", 429, upstream_status=status, retryable=True,
                         retry_after=guidance if guidance.isascii() and guidance.isdigit() else None)
    if 400 <= status < 500:
        raise CloudError("request_rejected", 422, upstream_status=status)
    if not response.is_success:
        raise CloudError("upstream_error", 502, upstream_status=status, retryable=status >= 500)
    return response
