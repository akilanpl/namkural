import json

import httpx
import pytest

from test_cloud_stt import stub

TODAY = "2026-11-29"
TURN = ("Innikki Lakshmi veetukku ponen. Avanga ezhu maasam pregnant. "
        "Follow-up panninen. Adutha visit PHC-la.")


def interpret(client, transcript, context=None):
    response = client.post("/api/interpret", json={"transcript": transcript, "language": "ta",
                           "today": TODAY, "context": context, "explicit_identity": True})
    assert response.status_code == 200
    return response.json()


@pytest.mark.parametrize("identity,expected", [
    ("Lakshmi", None), ("Lakshmi Murugan", None), ("Lakshmi Selvam", None),
    ("Lakshmi wife of Murugan", 1), ("Lakshmi, Murugan-oda manaivi", 1),
    ("லட்சுமி முருகன் மனைவி", 1), ("Lakshmi wife of Selvam", 2),
    ("Selvam wife Lakshmi", 2), ("Unknown Lakshmi", None), ("Lakshmi wife of Kumar", None),
])
def test_identity_requires_registered_evidence(client, identity, expected):
    draft, = interpret(client, identity + ", seven months pregnant. Follow-up completed. Next PHC visit Tuesday.")["drafts"]
    assert draft["beneficiary_id"] == expected
    assert draft["gestation_or_age_months"] == 7
    assert draft["activity"] == "follow_up"
    assert draft["next_visit_place"] == "PHC"
    assert draft["next_visit_date"] == "2026-12-01"


@pytest.mark.parametrize("explicit", [False, True])
def test_complete_turn_then_clarification_and_protected_save(client, counts, explicit):
    before = counts()
    initial = TURN.replace("Lakshmi", "Lakshmi wife of Murugan") if explicit else TURN
    draft, = interpret(client, initial)["drafts"]
    assert draft["beneficiary_id"] == (1 if explicit else None)
    assert draft["missing"] == (["next_visit_date"] if explicit else ["beneficiary", "next_visit_date"])
    if not explicit:
        assert [person["id"] for person in draft["ambiguous"]["beneficiary"]] == [1, 2]
        unclear = interpret(client, "Kumar", {"draft": draft, "asking_field": "beneficiary"})
        assert not unclear["answered"]
        resolved = interpret(client, "முருகன் மனைவி", {"draft": draft, "asking_field": "beneficiary"})
        assert resolved["answered"]
        draft, = resolved["drafts"]
        assert draft["missing"] == ["next_visit_date"]
    assert (draft["beneficiary_id"], draft["category"], draft["gestation_or_age_months"],
            draft["activity"], draft["next_visit_place"]) == (1, "pregnant", 7, "follow_up", "PHC")
    answer = interpret(client, "வர செவ்வாய்.", {"draft": draft, "asking_field": "next_visit_date"})
    draft, = answer["drafts"]
    assert answer["answered"] and draft["missing"] == [] and draft["next_visit_date"] == "2026-12-01"
    payload = {key: draft[key] for key in ("beneficiary_id", "category", "activity", "visit_date", "services_given",
                                          "danger_signs", "gestation_or_age_months", "next_visit_date", "next_visit_place")}
    payload.update(language="ta", transcript=initial, today=TODAY, now=TODAY + "T10:00:00+05:30", idempotency_key="voice-core-test")
    assert client.post("/api/visits", json=payload).status_code == 409
    assert counts() == before
    approval = interpret(client, "ஆமாம்", {"draft": draft, "asking_field": "confirm", "final_visit": payload})
    saved = client.post("/api/visits", json={**payload, "confirmation_token": approval["confirmation_token"]})
    assert saved.status_code == 201
    assert len(saved.json()["followup"]["reminder_times"]) == 2
    assert client.post("/api/visits", json=payload).json()["duplicate"]
    assert counts() == (before[0], before[1] + 1, before[2] + 1)


def element(tag, data):
    width = max(1, (len(data).bit_length() + 7) // 7)
    size = (len(data) | (1 << (7 * width))).to_bytes(width, "big")
    return bytes.fromhex(tag) + size + data


def audio_at(end):
    header = element("1a45dfa3", element("4282", b"webm"))
    tracks = element("1654ae6b", element("ae", element("86", b"A_OPUS")))
    def cluster(ms):
        return element("1f43b675", element("e7", ms.to_bytes(4, "big")) +
                       element("a3", b"\x81\x00\x00\x80\xf8\xff\xfe"))
    return header + bytes.fromhex("1853806701ffffffffffffff") + tracks + cluster(0) + cluster(end)


def upload(client, audio):
    return client.post("/api/stt?complete=true", data={"language": "ta"},
                       files={"file": ("visit.webm", audio, "audio/webm")})


@pytest.mark.parametrize("audio,code", [(b"", "invalid_upload"), (b"bad", "invalid_upload"),
                                        (audio_at(122000), "audio_too_long")])
def test_invalid_audio_never_reaches_provider(client, monkeypatch, audio, code):
    monkeypatch.setenv("SARVAM_API_KEY", "mock-only")
    stub(client, lambda _: pytest.fail("unexpected provider call"))
    assert upload(client, audio).json() == {"error": {"code": code}}


@pytest.mark.parametrize("end,transport", [(1000, "rest"), (40000, "batch")])
def test_full_recording_sent_once_with_no_local_persistence(client, monkeypatch, end, transport):
    monkeypatch.setenv("SARVAM_API_KEY", "mock-only")
    audio = audio_at(end)
    before = set(client.app.state.db_path.parent.iterdir())
    calls = []
    upload_url = "https://example.blob.core.windows.net/container/visit.webm"
    download_url = "https://example.blob.core.windows.net/container/0.json"

    def upstream(request):
        calls.append((request.method, request.url.path))
        if request.url.host == "api.sarvam.ai":
            assert request.headers["api-subscription-key"] == "mock-only"
        else:
            assert "api-subscription-key" not in request.headers
        path = request.url.path
        if path == "/speech-to-text":
            assert audio in request.content
            return httpx.Response(200, json={"transcript": TURN, "language_code": "ta-IN"})
        if path.endswith("/job/v1"):
            params = json.loads(request.content)["job_parameters"]
            assert (params["model"], params["mode"], params["language_code"]) == ("saaras:v4", "codemix", "ta-IN")
            assert "PHC" in params["keyterms"]
            return httpx.Response(202, json={"job_id": "mock-job"})
        if path.endswith("/upload-files"):
            return httpx.Response(200, json={"upload_urls": {"visit.webm": {"file_url": upload_url}}})
        if str(request.url) == upload_url:
            assert request.content == audio and request.headers["x-ms-blob-type"] == "BlockBlob"
            return httpx.Response(201)
        if path.endswith("/start"):
            return httpx.Response(202)
        if path.endswith("/status"):
            return httpx.Response(200, json={"job_state": "Completed", "job_details": [{"outputs": [{"file_name": "0.json"}]}]})
        if path.endswith("/download-files"):
            assert json.loads(request.content)["files"] == ["0.json"]
            return httpx.Response(200, json={"download_urls": {"0.json": {"file_url": download_url}}})
        if str(request.url) == download_url:
            return httpx.Response(200, json={"transcript": TURN, "language_code": "ta-IN"})
        pytest.fail("unexpected provider call")

    stub(client, upstream)
    response = upload(client, audio)
    assert response.status_code == 200
    assert response.json() == {"transcript": TURN, "language_code": "ta-IN", "engine": "sarvam",
                               "duration_ms": end + 120, "transport": transport}
    assert len(calls) == (1 if transport == "rest" else 7)
    assert set(client.app.state.db_path.parent.iterdir()) == before


def test_registered_full_alias_can_resolve_a_shared_name(people):
    from datetime import date

    from app.extractor import extract

    lakshmi = next(person for person in people if person["id"] == 1)
    lakshmi["aliases"].append("Lakshmi Murugan")
    draft, = extract(TURN.replace("Lakshmi", "Lakshmi Murugan"), "ta", people,
                     date.fromisoformat(TODAY), explicit_identity=True).drafts
    assert draft.beneficiary_id == 1


def test_registered_profile_is_not_reported_as_current_state(client):
    draft, = interpret(client, "Lakshmi wife of Murugan. Follow-up completed.")["drafts"]
    assert draft["beneficiary_id"] == 1 and draft["category"] == "pregnant"
    assert draft["field_provenance"]["category"] == "register"
    assert "category" not in draft["field_evidence"]


@pytest.mark.parametrize("response,expected", [
    (httpx.Response(403), 403), (httpx.Response(429), 429),
    (httpx.Response(503), 502), (httpx.Response(200, json={"transcript": 42}), 502),
    (httpx.Response(200, text="malformed"), 502), (None, 504),
])
def test_complete_upload_provider_failures_are_sanitized(client, monkeypatch, response, expected):
    monkeypatch.setenv("SARVAM_API_KEY", "mock-only")

    def upstream(request):
        if response is None:
            raise httpx.ReadTimeout("internal provider detail", request=request)
        return response

    stub(client, upstream)
    result = upload(client, audio_at(1000))
    assert result.status_code == expected
    assert set(result.json()) == {"error"}


def test_negated_activity_does_not_become_a_completed_visit(client):
    draft, = interpret(client, "Lakshmi wife of Murugan, seven months pregnant. Follow-up was not done.")["drafts"]
    assert draft["activity"] is None
    assert "activity" in draft["missing"]
