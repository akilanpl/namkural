import base64

import httpx
import pytest

from test_cloud_stt import stub, upload

WAV = base64.b64encode(b"RIFF\x04\x00\x00\x00WAVE").decode()


@pytest.mark.parametrize("initial", [None, 503])
def test_sarvam_short_stt_recovers_once(client, monkeypatch, initial):
    monkeypatch.setenv("SARVAM_API_KEY", "mock-only")
    calls = []

    def upstream(request):
        calls.append(request.url.path)
        if len(calls) == 1:
            if initial is None:
                raise httpx.ReadTimeout("mock timeout")
            return httpx.Response(initial)
        return httpx.Response(200, json={"transcript": "வணக்கம்", "language_code": "ta-IN"})

    stub(client, upstream)
    assert upload(client).json()["engine"] == "sarvam"
    assert len(calls) == 2
    health = client.get("/api/health").json()["sarvam_health"]
    assert health["stt"]["ready"] is True and health["stt"]["last_success"]
    assert health["tts"]["ready"] is None


@pytest.mark.parametrize(("status", "mapped", "label"), [
    (401, 401, "authentication"), (403, 403, "authentication"),
    (429, 429, "rate_limited"), (400, 422, "request_rejected"),
])
def test_sarvam_does_not_retry_4xx(client, monkeypatch, status, mapped, label):
    monkeypatch.setenv("SARVAM_API_KEY", "mock-only")
    calls = []

    def upstream(request):
        calls.append(request.url.path)
        return httpx.Response(status, headers={"Retry-After": "12"}, text="sensitive upstream body")

    stub(client, upstream)
    response = upload(client)
    assert response.status_code == mapped
    assert response.json() == {"error": {"code": label}}
    assert response.headers.get("Retry-After") == ("12" if status == 429 else None)
    assert len(calls) == 1
    health = client.get("/api/health").json()["sarvam_health"]["stt"]
    assert health["ready"] is (None if status == 400 else False)


def test_stt_and_tts_fail_and_recover_independently(client, monkeypatch):
    monkeypatch.setenv("SARVAM_API_KEY", "mock-only")
    fail = set()

    def upstream(request):
        kind = "stt" if request.url.path == "/speech-to-text" else "tts"
        if kind in fail:
            return httpx.Response(503)
        body = {"transcript": "test"} if kind == "stt" else {"audios": [WAV]}
        return httpx.Response(200, json=body)

    stub(client, upstream)
    say = lambda text: client.post("/api/tts", json={"language": "ta", "text": text})
    health = lambda: client.get("/api/health").json()["sarvam_health"]
    assert say("first").status_code == upload(client).status_code == 200
    fail.add("tts")
    assert say("second").status_code == 502
    assert health()["stt"]["ready"] is True and health()["tts"]["ready"] is False
    fail.clear()
    fail.add("stt")
    assert say("second").status_code == 200
    assert upload(client).status_code == 502
    assert health()["tts"]["ready"] is True and health()["stt"]["ready"] is False
    fail.clear()
    assert upload(client).status_code == 200
    assert health()["stt"]["ready"] is True
