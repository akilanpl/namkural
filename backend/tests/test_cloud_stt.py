import json
from email import policy
from email.parser import BytesParser

import httpx
import pytest

from app.providers.limits import outbound_client


def stub(client, handler):
    transport = httpx.MockTransport(handler)

    async def dependency():
        async with httpx.AsyncClient(transport=transport) as outbound:
            yield outbound

    client.app.dependency_overrides[outbound_client] = dependency


def upload(client, audio=b"synthetic-audio", language="ta"):
    return client.post("/api/stt", files={"file": ("visit.webm", audio, "audio/webm")},
                       data={"language": language})


@pytest.mark.parametrize("transcript", ["வணக்கம்", ""])
def test_stt_upload_is_in_memory(client, monkeypatch, transcript):
    monkeypatch.setenv("SARVAM_API_KEY", "test-only")
    db_dir = client.app.state.db_path.parent
    before = set(db_dir.iterdir())

    def upstream(request):
        assert str(request.url) == "https://api.sarvam.ai/speech-to-text"
        assert request.headers["api-subscription-key"] == "test-only"
        message = BytesParser(policy=policy.default).parsebytes(
            b"Content-Type: " + request.headers["content-type"].encode() + b"\r\n\r\n" + request.content
        )
        parts = {part.get_param("name", header="content-disposition"): part for part in message.iter_parts()}
        assert parts["file"].get_filename() == "visit.webm"
        assert parts["file"].get_content_type() == "audio/webm"
        assert parts["file"].get_payload(decode=True) == b"synthetic-audio"
        assert {key: parts[key].get_content() for key in ("model", "mode", "language_code")} == {
            "model": "saaras:v4", "mode": "codemix", "language_code": "ta-IN",
        }
        terms = json.loads(parts["keyterms"].get_payload(decode=True))
        assert len(terms) <= 50 and all(len(item) <= 64 for item in terms)
        assert {"Lakshmi", "லட்சுமி", "Murugan", "ANC"} <= set(terms)
        assert terms.index("லட்சுமி") < terms.index("Lakshmi") < terms.index("ANC")
        return httpx.Response(200, json={"transcript": transcript, "language_code": "ta-IN"})

    stub(client, upstream)
    response = upload(client)
    assert response.status_code == 200
    assert response.json() == {"transcript": transcript, "language_code": "ta-IN", "engine": "sarvam"}
    assert set(db_dir.iterdir()) == before


@pytest.mark.parametrize(("upstream", "status", "code"), [
    (429, 429, "rate_limited"), (500, 502, "upstream_error"), (None, 504, "timeout"),
])
def test_stt_failure_mapping(client, monkeypatch, upstream, status, code):
    monkeypatch.setenv("SARVAM_API_KEY", "test-only")

    def handler(request):
        if upstream is None:
            raise httpx.ReadTimeout("timeout", request=request)
        return httpx.Response(upstream, text="do not forward")

    stub(client, handler)
    response = upload(client)
    assert response.status_code == status
    assert response.json() == {"error": {"code": code}}


@pytest.mark.parametrize(("audio", "language", "has_key", "status", "code"), [
    (b"x", "ta", False, 503, "key_not_set"),
    (b"x" * (2 * 1024 * 1024 + 1), "ta", True, 413, "too_large"),
    (b"x", "fr", True, 422, "invalid_upload"),
])
def test_stt_rejects_without_upstream(client, monkeypatch, audio, language, has_key, status, code):
    monkeypatch.setenv("SARVAM_API_KEY", "test-only" if has_key else "")
    stub(client, lambda _: pytest.fail("unexpected upstream call"))
    response = upload(client, audio, language)
    assert response.status_code == status
    assert response.json()["error"]["code"] == code
