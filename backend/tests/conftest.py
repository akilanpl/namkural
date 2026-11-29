import json
from datetime import date
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.db import connect, list_beneficiaries
from app.main import create_app

TODAY = date(2026, 12, 2)
UTTERANCES = json.loads((Path(__file__).parent / "fixtures/utterances.json").read_text(encoding="utf-8"))


@pytest.fixture(autouse=True)
def use_test_clock(monkeypatch, tmp_path):
    monkeypatch.setenv("ALLOW_TIME_OVERRIDE", "true")
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    monkeypatch.delenv("RESEED_ON_START", raising=False)


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(data_dir=tmp_path, seed_today=TODAY)) as test_client:
        yield test_client


@pytest.fixture
def people(client):
    with connect(client.app.state.db_path) as conn:
        return list_beneficiaries(conn)


@pytest.fixture
def counts(client):
    def read_counts():
        with connect(client.app.state.db_path) as conn:
            return tuple(conn.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
                         for table in ("beneficiaries", "visits", "followups"))
    return read_counts


@pytest.fixture
def first_utterance():
    fixture = UTTERANCES[0]
    return {"transcript": fixture["transcript"], "language": fixture["language"], "today": TODAY.isoformat()}


@pytest.fixture
def visit_payload(first_utterance):
    return {
        **first_utterance,
        "idempotency_key": "test-visit-01",
        "beneficiary_id": 1,
        "gestation_or_age_months": 7,
        "activity": "follow_up",
        "next_visit_date": "2026-12-08",
        "next_visit_place": "PHC",
        "now": "2026-12-02T10:00:00+05:30",
    }
