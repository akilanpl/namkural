from contextlib import contextmanager
from hashlib import sha256
import json
import secrets
from threading import Lock
from time import monotonic

TOKEN_TTL_SECONDS = 600


class ConfirmationError(Exception):
    def __init__(self, code: str):
        self.code = code


def fingerprint(payload, visit_date, category) -> bytes:
    data = payload.model_dump(mode="json", exclude={"confirmation_token"})
    data["visit_date"] = visit_date.isoformat()
    data["category"] = category
    return sha256(json.dumps(data, sort_keys=True, separators=(",", ":")).encode()).digest()


class Confirmations:
    def __init__(self, clock=monotonic):
        self._clock = clock
        self._lock = Lock()
        self._tokens: dict[bytes, tuple[bytes, float, bool]] = {}

    def issue(self, bound: bytes) -> str:
        with self._lock:
            now = self._clock()
            self._tokens = {key: entry for key, entry in self._tokens.items() if entry[1] > now}
            token = secrets.token_urlsafe(32)
            self._tokens[sha256(token.encode()).digest()] = (bound, now + TOKEN_TTL_SECONDS, False)
            return token

    @contextmanager
    def authorize(self, token: str | None, bound: bytes):
        if not token:
            raise ConfirmationError("confirmation_required")
        key = sha256(token.encode()).digest()
        with self._lock:
            entry = self._tokens.get(key)
            if entry is None:
                raise ConfirmationError("confirmation_invalid")
            expected, expires, consumed = entry
            if self._clock() >= expires:
                raise ConfirmationError("confirmation_expired")
            if consumed:
                raise ConfirmationError("confirmation_consumed")
            if not secrets.compare_digest(expected, bound):
                raise ConfirmationError("confirmation_mismatch")
            # The caller commits before leaving this block. Exceptions leave the token usable.
            yield
            self._tokens[key] = (expected, expires, True)
