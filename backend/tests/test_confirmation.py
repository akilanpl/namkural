from concurrent.futures import ThreadPoolExecutor

import pytest

from app.confirmation import Confirmations
from app.routes import visits


def test_new_save_requires_valid_token(client, visit_payload, counts):
    for extra, code in [({}, "confirmation_required"), ({"confirmation_token": "unknown"}, "confirmation_invalid")]:
        response = client.post("/api/visits", json={**visit_payload, **extra})
        assert response.status_code == 409
        assert response.json() == {"error": {"code": code}}
    assert counts() == (8, 14, 14)


@pytest.mark.parametrize(("text", "changes", "field", "intent"), [
    ("இல்லை", {}, "confirm", "confirm_no"),
    ("maybe", {}, "confirm", "unknown"),
    ("ஆமாம்", {"missing": ["beneficiary"]}, "confirm", "confirm_yes"),
    ("ஆமாம்", {"beneficiary_id": None}, "confirm", "confirm_yes"),
    ("ஆமாம்", {"next_visit_date": None}, "confirm", "confirm_yes"),
    ("ஆமாம்", {"ambiguous": {"beneficiary": [
        {"id": 1, "name": "Lakshmi", "husband_name": "Murugan", "village": "Pudur", "category": "pregnant"},
    ]}}, "confirm", "confirm_yes"),
    ("date", {}, "correction_field", "answer"),
])
def test_no_token_for_unconfirmed_or_incomplete_context(confirm_visit, visit_payload, counts, text, changes, field, intent):
    result = confirm_visit(visit_payload, text=text, draft_changes=changes, asking_field=field, require_token=False)
    assert result["intent"] == intent
    assert "confirmation_token" not in result
    assert counts() == (8, 14, 14)


def test_confirmation_binds_fields_and_consumes_only_on_success(client, confirm_visit, visit_payload, counts):
    confirmed = confirm_visit(visit_payload)
    token = confirmed["confirmation_token"]
    assert token not in client.get("/api/health").text
    for change in [
        {"next_visit_date": "2026-12-09"}, {"gestation_or_age_months": 8}, {"beneficiary_id": 2},
        {"category": "child"}, {"next_visit_place": "CHC"}, {"services_given": ["ors"]},
        {"danger_signs": ["bleeding"]}, {"transcript": "changed"}, {"idempotency_key": "different-key"},
        {"visit_date": "2026-12-01"}, {"language": "en"}, {"activity": "awareness"},
    ]:
        rejected = client.post("/api/visits", json={**confirmed, **change})
        assert rejected.status_code == 409 and rejected.json()["error"]["code"] == "confirmation_mismatch"
    assert counts() == (8, 14, 14)

    saved = client.post("/api/visits", json=confirmed)
    assert saved.status_code == 201
    assert token not in saved.text
    assert saved.json()["followup"]["due_date"] == "2026-12-08"
    assert counts() == (8, 15, 15)
    duplicate = client.post("/api/visits", json=visit_payload)
    assert duplicate.status_code == 200 and duplicate.json()["duplicate"]
    assert duplicate.json()["visit"] == saved.json()["visit"]
    reused = client.post("/api/visits", json={**confirmed, "idempotency_key": "different-key"})
    assert reused.status_code == 409 and reused.json()["error"]["code"] == "confirmation_consumed"
    assert counts() == (8, 15, 15)


def test_expiry_and_restart_reject_tokens(client, confirm_visit, visit_payload, counts):
    tick = [100.0]
    client.app.state.confirmations = Confirmations(clock=lambda: tick[0])
    confirmed = confirm_visit(visit_payload)
    tick[0] += 600
    expired = client.post("/api/visits", json=confirmed)
    assert expired.status_code == 409 and expired.json()["error"]["code"] == "confirmation_expired"
    client.app.state.confirmations = Confirmations()
    lost = client.post("/api/visits", json=confirmed)
    assert lost.status_code == 409 and lost.json()["error"]["code"] == "confirmation_invalid"
    assert counts() == (8, 14, 14)


def test_failed_transaction_does_not_consume_token(client, confirm_visit, visit_payload, counts, monkeypatch):
    confirmed = confirm_visit(visit_payload)
    actual = visits.insert_visit

    def fail_after_insert(*args):
        actual(*args)
        raise RuntimeError("test rollback")

    with monkeypatch.context() as patch:
        patch.setattr(visits, "insert_visit", fail_after_insert)
        assert client.post("/api/visits", json=confirmed).status_code == 500
    assert counts() == (8, 14, 14)
    assert client.post("/api/visits", json=confirmed).status_code == 201
    assert counts() == (8, 15, 15)


def test_concurrent_distinct_keys_cannot_share_token(client, confirm_visit, visit_payload, counts):
    confirmed = confirm_visit(visit_payload)
    other = {**confirmed, "idempotency_key": "other-key"}
    with ThreadPoolExecutor(max_workers=2) as pool:
        first, second = pool.map(lambda payload: client.post("/api/visits", json=payload), [confirmed, other])
    assert first.status_code == 201 and second.status_code == 409
    assert counts() == (8, 15, 15)


def test_invalid_fully_populated_draft_cannot_get_token(confirm_visit, visit_payload, counts):
    result = confirm_visit({**visit_payload, "gestation_or_age_months": 13}, require_token=False)
    assert "confirmation_token" not in result
    assert result["confirmation_error"]["invalid"] == {"gestation_or_age_months": "out_of_range"}
    assert counts() == (8, 14, 14)
