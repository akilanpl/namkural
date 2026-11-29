import logging
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta

from app.config import IST
from app.extractor import extract
from conftest import TODAY


def test_interpret_does_not_write(client, counts, first_utterance):
    before = counts()
    assert client.post("/api/interpret", json=first_utterance).status_code == 200
    assert counts() == before


def test_only_successful_save_creates_visit(client, counts, visit_payload, confirm_visit):
    before = counts()
    invalid = {**visit_payload, "next_visit_date": None}
    assert client.post("/api/visits", json=invalid).status_code == 422
    assert counts() == before
    assert client.post("/api/visits", json=confirm_visit(visit_payload)).status_code == 201
    assert counts() == (before[0], before[1] + 1, before[2] + 1)


def test_no_invented_values(people):
    result = extract("hello how are you doing today", "en", people, TODAY)
    assert result.drafts == []
    assert result.warnings == ["no_visit_content"]


def test_transcript_is_not_logged(client, caplog, capsys, visit_payload, confirm_visit):
    marker = "unique-transcript-marker"
    with caplog.at_level(logging.INFO, logger="uvicorn.error"):
        assert client.post("/api/interpret", json={"transcript": marker, "language": "en"}).status_code == 200
        assert client.post("/api/visits", json=confirm_visit({**visit_payload, "transcript": marker})).status_code == 201
        assert client.post("/api/interpret", json={"transcript": marker, "language": marker}).status_code == 422
    logs = [record.getMessage() for record in caplog.records if record.name == "uvicorn.error"]
    assert logs == ["POST /api/interpret 200", "POST /api/interpret 200", "POST /api/visits 201", "POST /api/interpret 422"]
    captured = capsys.readouterr()
    assert marker not in caplog.text + captured.out + captured.err


def test_request_clock_ignores_overrides_when_disabled(client, monkeypatch, visit_payload, confirm_visit):
    monkeypatch.setenv("ALLOW_TIME_OVERRIDE", "false")
    before = datetime.now(IST).date()
    draft = client.post("/api/interpret", json={
        "transcript": "Lakshmi follow-up tomorrow", "language": "en", "today": "2000-01-01"
    }).json()
    actual_today = datetime.fromisoformat(draft["today"]).date()
    assert before <= actual_today <= datetime.now(IST).date()
    assert draft["drafts"][0]["next_visit_date"] == (actual_today + timedelta(days=1)).isoformat()
    saved = client.post("/api/visits", json=confirm_visit({
        **visit_payload, "today": "2000-01-01", "now": "2000-01-01T00:00:00+05:30",
        "next_visit_date": (actual_today + timedelta(days=2)).isoformat(),
    }))
    assert saved.status_code == 201
    visit_date = datetime.fromisoformat(saved.json()["visit"]["created_at"]).date()
    assert before <= visit_date <= datetime.now(IST).date()


def test_concurrent_retries_create_only_one_visit(client, counts, visit_payload, confirm_visit):
    confirmed = confirm_visit(visit_payload)
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda _: client.post("/api/visits", json=confirmed), range(2)))
    assert sorted(response.status_code for response in responses) == [200, 201]
    assert responses[0].json()["visit"] == responses[1].json()["visit"]
    assert counts() == (8, 15, 15)
