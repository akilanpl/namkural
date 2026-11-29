import base64
import json
import os

import httpx
import pytest

from app.providers import tts_cache
from test_cloud_stt import stub

WAV = b"RIFF\x04\x00\x00\x00WAVE"


@pytest.mark.parametrize("flash", [False, True])
def test_tts_cache_and_payload(client, monkeypatch, flash):
    monkeypatch.setenv("SARVAM_API_KEY", "test-only")
    model = "bulbul:v4-flash" if flash else "bulbul:v3"
    monkeypatch.setenv("SARVAM_TTS_MODEL", model)
    monkeypatch.setenv("SARVAM_TTS_SPEAKER", "" if flash else "ritu")
    calls = []

    def handler(request):
        calls.append(request)
        assert request.url.path == "/text-to-speech"
        assert request.headers["api-subscription-key"] == "test-only"
        expected = {"text": "வணக்கம்", "language_code": "ta-IN", "model": model, "pace": 0.95,
                    "speech_sample_rate": 22050, "enable_preprocessing": True, "output_audio_codec": "wav"}
        if not flash:
            expected["speaker"] = "ritu"
        assert json.loads(request.content) == expected
        return httpx.Response(200, json={"audios": [base64.b64encode(WAV).decode()]})

    stub(client, handler)
    for expected in ("miss", "hit"):
        response = client.post("/api/tts", json={"text": "வணக்கம்", "language": "ta"})
        assert response.status_code == 200 and response.content == WAV
        assert response.headers["x-cache"] == expected
        assert response.headers["content-type"] == "audio/wav"
    assert len(calls) == 1
    assert client.get("/api/health").json()["limits"]["used_today"] == 1


@pytest.mark.parametrize(("text", "key", "status"), [("hi", "", 503), ("x" * 501, "test", 422), ("", "test", 422)])
def test_tts_validation(client, monkeypatch, text, key, status):
    monkeypatch.setenv("SARVAM_API_KEY", key)
    stub(client, lambda _: pytest.fail("unexpected upstream call"))
    result = client.post("/api/tts", json={"text": text, "language": "en"})
    assert result.status_code == status
    if not key:
        assert result.json() == {"error": {"code": "key_not_set"}}


@pytest.mark.parametrize("limit", ["MAX_FILES", "MAX_BYTES"])
def test_evict_oldest(tmp_path, monkeypatch, limit):
    monkeypatch.setattr(tts_cache, limit, 2 if limit == "MAX_FILES" else 2 * len(WAV))
    cache = tts_cache.TtsCache(tmp_path)
    paths = [cache.path(text, "ta", "model", "", 1) for text in ("one", "two", "three")]
    for index, path in enumerate(paths):
        cache.write(path, WAV)
        os.utime(path, (100 + index, 100 + index))
    assert not paths[0].exists() and paths[1].exists() and paths[2].exists()
