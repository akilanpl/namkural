from collections import Counter
from datetime import datetime

import pytest

from app.db import connect
from app.seed import seed
from conftest import TODAY


def test_health(client, monkeypatch):
    monkeypatch.delenv("SARVAM_API_KEY", raising=False)
    monkeypatch.setenv("GROQ_API_KEY", "example-key")
    response = client.get("/api/health")
    assert response.status_code == 200
    payload = response.json()
    assert (payload["status"], payload["app"], payload["version"], payload["db"]) == (
        "ok", "namkural", "0.1.0", "ok"
    )
    assert payload["keys"] == {"sarvam": False, "groq": True}
    assert datetime.fromisoformat(payload["now"]).strftime("%z") == "+0530"
    assert "example-key" not in response.text


def test_beneficiaries(client):
    response = client.get("/api/beneficiaries")
    assert response.status_code == 200
    people = response.json()
    assert len(people) == 8
    assert sum(person["name"] == "Lakshmi" for person in people) == 2
    assert people[0]["aliases"] == ["Lakshmi", "Laxmi", "லட்சுமி", "லக்ஷ்மி", "लक्ष्मी"]


def test_seed_idempotency(client, counts):
    with connect(client.app.state.db_path) as conn:
        seed(conn, TODAY)
        seed(conn, TODAY)
    assert counts() == (8, 14, 14)


def test_followup_buckets(client):
    expected = {"overdue": 3, "due_today": 2, "upcoming": 5, "done": 4}
    response = client.get("/api/followups", params={"today": TODAY})
    assert response.status_code == 200
    followups = response.json()
    assert Counter(followup["bucket"] for followup in followups) == expected
    assert [row["due_date"] for row in followups] == sorted(row["due_date"] for row in followups)
    for bucket, count in expected.items():
        rows = client.get("/api/followups", params={"status": bucket, "today": TODAY}).json()
        assert len(rows) == count
        assert all(row["bucket"] == bucket for row in rows)
    assert len(client.get("/api/followups", params={"status": "open", "today": TODAY}).json()) == 10


def test_interpret(client, first_utterance):
    response = client.post("/api/interpret", json=first_utterance)
    assert response.status_code == 200
    result = response.json()
    assert result["engine"] == "rules"
    assert result["today"] == TODAY.isoformat()
    draft, = result["drafts"]
    assert draft["beneficiary_id"] == 1
    assert draft["gestation_or_age_months"] == 7
    assert draft["activity"] == "follow_up"
    assert draft["missing"] == ["next_visit_date"]


def test_save_visit_and_retry(client, visit_payload, counts, confirm_visit):
    response = client.post("/api/visits", json=confirm_visit(visit_payload))
    assert response.status_code == 201
    saved = response.json()
    assert saved["duplicate"] is False
    assert saved["visit"]["activity"] == "follow_up"
    assert saved["visit"]["category"] == "pregnant"
    assert saved["visit"]["visit_date"] == TODAY.isoformat()
    assert saved["followup"]["reminder_times"] == [
        "2026-12-07T08:00:00+05:30", "2026-12-08T08:00:00+05:30"
    ]
    assert counts() == (8, 15, 15)
    assert client.get("/api/beneficiaries").json()[0]["gestation_or_age_months"] == 7
    followups = client.get("/api/followups", params={"status": "upcoming", "today": TODAY}).json()
    row = next(row for row in followups if row["id"] == saved["followup"]["id"])
    assert row["beneficiary_name"] == "Lakshmi"
    assert row["due_date"] == "2026-12-08"
    assert row["reminder_times"] == saved["followup"]["reminder_times"]

    retry = client.post("/api/visits", json={**visit_payload, "gestation_or_age_months": 8})
    assert retry.status_code == 200
    assert retry.json() == {**saved, "duplicate": True}
    assert counts() == (8, 15, 15)
    assert client.get("/api/beneficiaries").json()[0]["gestation_or_age_months"] == 7

    new_key = client.post("/api/visits", json=confirm_visit({**visit_payload, "idempotency_key": "test-visit-02"}))
    assert new_key.status_code == 201
    assert new_key.json()["visit"]["id"] != saved["visit"]["id"]
    assert counts() == (8, 16, 16)


@pytest.mark.parametrize(("changes", "missing", "invalid"), [
    ({"beneficiary_id": None}, ["beneficiary"], {}),
    ({"create_beneficiary": {"name": "Example", "category": "pregnant"}}, [], {"beneficiary": "provide_one"}),
    ({"beneficiary_id": 9999}, [], {"beneficiary_id": "not_found"}),
    ({"activity": None}, ["activity"], {}),
    ({"next_visit_date": None}, ["next_visit_date"], {}),
    ({"next_visit_date": "2026-12-02"}, [], {"next_visit_date": "must_be_after_visit_date"}),
    ({"visit_date": "2026-12-03"}, [], {"visit_date": "in_future"}),
    ({"visit_date": "2026-11-01"}, [], {"visit_date": "too_old"}),
    ({"gestation_or_age_months": 0}, [], {"gestation_or_age_months": "out_of_range"}),
    ({"gestation_or_age_months": 11}, [], {"gestation_or_age_months": "out_of_range"}),
    ({"category": "child", "gestation_or_age_months": -1}, [], {"gestation_or_age_months": "out_of_range"}),
    ({"category": "child", "gestation_or_age_months": 61}, [], {"gestation_or_age_months": "out_of_range"}),
    ({"category": "questionable"}, [], {"category": "unknown_value"}),
    ({"activity": "questionable"}, [], {"activity": "unknown_value"}),
    ({"services_given": ["Iron"]}, [], {"services_given": "unknown_value"}),
    ({"danger_signs": ["headache"]}, [], {"danger_signs": "unknown_value"}),
    ({"next_visit_place": "phc"}, [], {"next_visit_place": "unknown_value"}),
    ({"language": "tamil"}, [], {"language": "unknown_value"}),
    ({"idempotency_key": "malformed key"}, [], {"idempotency_key": "invalid_format"}),
])
def test_visit_validation(client, counts, visit_payload, changes, missing, invalid):
    response = client.post("/api/visits", json={**visit_payload, **changes})
    assert response.status_code == 422
    assert response.json() == {"error": {"code": "validation_failed", "missing": missing, "invalid": invalid}}
    assert counts() == (8, 14, 14)


def test_create_beneficiary(client, visit_payload, counts, confirm_visit):
    response = client.post("/api/visits", json=confirm_visit({
        **visit_payload, "beneficiary_id": None, "activity": "awareness", "next_visit_date": None,
        "create_beneficiary": {"name": "Example", "category": "other", "village": "Pudur"},
    }))
    assert response.status_code == 201
    saved = response.json()
    assert saved["visit"]["beneficiary_id"] == 9
    assert saved["visit"]["category"] == "other"
    assert saved["followup"] is None
    person = client.get("/api/beneficiaries").json()[-1]
    assert person["aliases"] == ["Example"]
    assert person["gestation_or_age_months"] == 7
    assert counts() == (9, 15, 14)
