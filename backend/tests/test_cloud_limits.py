import httpx
import pytest

from test_cloud_stt import stub, upload


@pytest.mark.parametrize(("setting", "reason"), [("CLOUD_RATE_PER_MIN", "rate_limited"), ("CLOUD_DAILY_CAP", "cap")])
def test_shared_limits(client, monkeypatch, setting, reason):
    monkeypatch.setenv("SARVAM_API_KEY", "test")
    monkeypatch.setenv("GROQ_API_KEY", "test")
    monkeypatch.setenv("LLM_PROVIDER", "groq")
    monkeypatch.setenv(setting, "1")
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(200, json={"transcript": "வணக்கம்"})

    stub(client, handler)
    assert upload(client).status_code == 200
    blocked = upload(client)
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == ("cap_reached" if reason == "cap" else reason)
    interpreted = client.post("/api/interpret", json={"transcript": "Lakshmi follow-up Friday", "language": "en"}).json()
    assert interpreted["engine"] == "rules" and interpreted["llm"]["fallback_reason"] == reason
    assert len(calls) == 1
