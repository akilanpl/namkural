import sqlite3
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.db import connect
from app.main import create_app


TODAY = "2026-11-29"
NOW = TODAY + "T10:00:00+05:30"


def action(kind, **fields):
    return {"kind": kind, "idempotency_key": uuid4().hex, **fields}


def apply(client, draft, expected=201):
    approved = client.post("/api/care/confirm", json={"action": draft, "approved": True, "now": NOW})
    assert approved.status_code == 200, approved.text
    saved = client.post("/api/care/actions", json={"action": draft, "now": NOW, **approved.json()})
    assert saved.status_code == expected, saved.text
    return saved.json()


def interpret(client, text):
    response = client.post("/api/interpret", json={"language": "ta", "explicit_identity": True,
        "care_actions": True, "today": TODAY, "transcript": text})
    assert response.status_code == 200
    return response.json()


def resolve(client, draft, **answer):
    response = client.post("/api/care/resolve", json={"action": draft["action"], "field": draft["field"],
        "candidates": [item["id"] for item in draft["choices"]], "today": TODAY, **answer})
    assert response.status_code == 200
    return response.json()


def test_voice_reminder_asks_only_which_lakshmi_and_preserves_date_and_place(client):
    result = interpret(client, "Lakshmi-ku next Tuesday PHC follow-up remind pannu.")
    assert result["intent"] == "care_action" and result["llm"]["fallback_reason"] == "skipped"
    draft = result["care"]
    assert draft["field"] == "beneficiary" and [item["id"] for item in draft["choices"]] == [1, 2]
    resolved = resolve(client, draft, text="முருகன் மனைவி.")
    assert resolved["field"] is None
    data = resolved["action"]
    assert (data["beneficiary_id"], data["due"], data["place"]) == (1, "2026-12-01", "PHC")
    assert client.post("/api/care/actions", json={"action": data, "now": NOW}).status_code == 409
    saved = apply(client, data)
    replay = client.post("/api/care/actions", json={"action": data, "now": NOW})
    assert replay.json() == {"id": saved["id"], "duplicate": True}
    row, = [r for r in client.get("/api/followups", params={"today": TODAY}).json() if r["id"] == saved["id"]]
    assert row["visit_id"] is None and row["bucket"] == "upcoming" and row["programme"] == "maternal"


@pytest.mark.parametrize("kind,status", [("followup_complete", "done"), ("followup_cancel", "cancelled")])
def test_open_tasks_can_move_across_buckets_and_keep_history(client, kind, status):
    created = apply(client, action("followup_create", beneficiary_id=8, due=TODAY, place="PHC"))
    task = created["id"]
    def row(day):
        return next(r for r in client.get("/api/followups", params={"today": day}).json() if r["id"] == task)
    assert row(TODAY)["bucket"] == "due_today"
    assert row("2026-11-30")["bucket"] == "overdue" and row("2026-11-30")["status"] == "open"
    assert apply(client, action("followup_reschedule", id=task, due="2026-12-04"))["id"] == task
    assert row(TODAY)["bucket"] == "upcoming"
    assert apply(client, action(kind, id=task))["id"] == task
    assert row(TODAY)["status"] == status
    history = client.get(f"/api/care/followups/{task}/history").json()
    assert [event["kind"] for event in history] == ["followup_create", "followup_reschedule", kind]
    assert history[1]["before"]["due_date"] == TODAY


def test_voice_referral_and_explicit_attendance_link_to_same_task(client):
    draft = interpret(client, "Dr Kumar Lakshmi-a PHC-ku refer pannaru. Next Thursday poganum.")["care"]
    assert draft["field"] == "beneficiary"
    ready = resolve(client, draft, choice=2)
    referral = apply(client, ready["action"])["id"]
    row, = client.get("/api/care/referrals", params={"beneficiary_id": 2}).json()
    assert (row["id"], row["clinician"], row["destination"], row["source"], row["status"]) == (
        referral, "Dr Kumar", "PHC", "clinician_reported", "pending")
    linked, = [r for r in client.get("/api/followups").json() if r["referral_id"] == referral]
    assert linked["due_date"] == "2026-12-03"
    apply(client, action("followup_reschedule", id=linked["id"], due="2026-12-04"))
    row, = client.get("/api/care/referrals", params={"beneficiary_id": 2}).json()
    assert (row["expected_on"], row["scheduled_on"], row["status"]) == ("2026-12-03", "2026-12-04", "pending")
    attendance = interpret(client, "Lakshmi PHC-ku poittanga.")["care"]
    attendance = resolve(client, attendance, choice=2)
    assert attendance["action"]["id"] == referral
    apply(client, attendance["action"])
    row, = client.get("/api/care/referrals", params={"beneficiary_id": 2}).json()
    assert (row["status"], row["attendance_source"], row["clinician"]) == (
        "attended", "reported_unspecified", "Dr Kumar")


def test_referral_without_date_has_no_task_and_idempotent_retry(client):
    draft = action("referral_create", beneficiary_id=6, place="PHC", note="Reported request for review")
    saved = apply(client, draft)
    assert apply(client, draft, 200) == {**saved, "duplicate": True}
    assert not any(r["referral_id"] == saved["id"] for r in client.get("/api/followups").json())


def test_inventory_receipt_issue_adjustment_discard_and_threshold(client):
    item = apply(client, action("kit_item", name="ORS", unit="packets", threshold=15))["id"]
    received = interpret(client, "PHC-la irundhu twenty ORS packets vandhuchu.")["care"]
    assert received["field"] is None and received["action"]["quantity"] == 20
    assert client.post("/api/care/actions", json={"action": received["action"], "now": NOW}).status_code == 409
    assert next(row for row in client.get("/api/care/kit").json() if row["id"] == item)["balance"] == 0
    apply(client, received["action"])
    assert apply(client, received["action"], 200)["duplicate"]
    issued = interpret(client, "Innikki five ORS packets issue panninen.")["care"]
    assert issued["action"]["id"] == item
    apply(client, issued["action"])
    assert not next(row for row in client.get("/api/care/kit").json() if row["id"] == item)["low"]
    apply(client, action("adjusted", id=item, quantity=-2, note="Count correction"))
    apply(client, action("discarded", id=item, quantity=1, note="Packet damaged"))
    summary = next(row for row in client.get("/api/care/kit").json() if row["id"] == item)
    assert summary["balance"] == 12 and summary["low"]
    assert len(client.get(f"/api/care/kit/{item}/movements").json()) == 4
    for draft, error in [
        (action("issued", id=item, quantity=13), "insufficient_stock"),
        (action("adjusted", id=item, quantity=1), "note_required"),
    ]:
        assert client.post("/api/care/confirm", json={"action": draft, "approved": True, "now": NOW}).json()["detail"] == error
    assert interpret(client, "Lakshmi-ku ORS kuduthen")["intent"] != "care_action"


def test_followup_commands_never_choose_from_multiple_open_records(client):
    for due in ("2026-12-01", "2026-12-03"):
        apply(client, action("followup_create", beneficiary_id=8, due=due, place="PHC"))
    draft = interpret(client, "Sunita PHC visit Friday-ku change pannu.")["care"]
    assert draft["field"] == "task" and len(draft["choices"]) == 2
    chosen = resolve(client, draft, choice=draft["choices"][0]["id"])
    assert apply(client, chosen["action"])["id"] == chosen["action"]["id"]
    complete = interpret(client, "Innikki Sunita follow-up mudichitten.")["care"]
    expected = {r["id"] for r in client.get("/api/followups?status=open").json() if r["beneficiary_id"] == 8}
    assert complete["field"] == "task" and len(expected) > 1
    assert {r["id"] for r in complete["choices"]} == expected


def test_migrates_legacy_followup_and_preserves_its_identity(tmp_path):
    legacy = sqlite3.connect(tmp_path / "namkural.db")
    schema = Path(__file__).parents[1].joinpath("app/schema.sql").read_text()
    legacy.executescript(schema[:schema.index("CREATE TABLE IF NOT EXISTS referrals")] + """
        CREATE TABLE followups (
            id INTEGER PRIMARY KEY, visit_id INTEGER NOT NULL REFERENCES visits(id),
            beneficiary_id INTEGER NOT NULL REFERENCES beneficiaries(id), due_date TEXT NOT NULL,
            place TEXT, status TEXT DEFAULT 'open' CHECK (status IN ('open','done')),
            reminder_times TEXT DEFAULT '[]', done_at TEXT);
        INSERT INTO beneficiaries(id,name,aliases,category) VALUES(123,'Synthetic','[]','other');
        INSERT INTO visits(id,idempotency_key,beneficiary_id,visit_date,category,activity,created_at)
          VALUES(123,'legacy-key',123,'2026-11-01','other','awareness','2026-11-01');
        INSERT INTO followups VALUES(321,123,123,'2026-12-01','PHC','open','["existing"]',NULL);
    """)
    legacy.close()
    for _ in range(2):
        with TestClient(create_app(data_dir=tmp_path)) as instance:
            original, = [r for r in instance.get("/api/followups").json() if r["id"] == 321]
            assert original["visit_id"] == original["beneficiary_id"] == 123
            assert original["reminder_times"] == ["existing"]
            with connect(tmp_path / "namkural.db") as conn:
                assert conn.execute("PRAGMA foreign_key_check").fetchall() == []


def test_existing_confirmed_visit_reuses_its_followup_and_referral_on_retry(client, visit_payload, confirm_visit):
    payload = {**visit_payload, "activity": "referral", "transcript": "Dr Kumar referred Lakshmi to PHC."}
    saved = client.post("/api/visits", json=confirm_visit(payload))
    assert saved.status_code == 201
    replay = client.post("/api/visits", json=payload)
    assert replay.json()["duplicate"]
    visit_id = saved.json()["visit"]["id"]
    referrals = [row for row in client.get("/api/care/referrals").json() if row["visit_id"] == visit_id]
    assert len(referrals) == 1 and referrals[0]["clinician"] == "Dr Kumar"
    rows = [row for row in client.get("/api/followups").json() if row["visit_id"] == visit_id]
    assert len(rows) == 1 and rows[0]["referral_id"] == referrals[0]["id"]

    no_date = {**payload, "idempotency_key": "no-explicit-date", "next_visit_date": None}
    saved = client.post("/api/visits", json=confirm_visit(no_date))
    assert saved.status_code == 201 and saved.json()["followup"] is None


def test_optional_and_unknown_programme_labels_do_not_generate_dates(client):
    pending = interpret(client, "Sunita follow-up remind pannu.")["care"]
    assert pending["field"] == "date" and pending["action"]["programme"] is None
    draft = action("followup_create", beneficiary_id=8, programme="unsupported", due=TODAY)
    saved = apply(client, draft)
    row, = [row for row in client.get("/api/followups").json() if row["id"] == saved["id"]]
    assert row["programme"] == "general" and row["due_date"] == TODAY


def test_tokens_reject_changed_action_and_stale_stock_balance(client):
    item = apply(client, action("kit_item", name="Synthetic", unit="packets"))["id"]
    draft = action("received", id=item, quantity=5)
    response = client.post("/api/care/confirm", json={"action": draft, "approved": True, "now": NOW})
    token = response.json()["confirmation_token"]
    changed = client.post("/api/care/actions", json={"action": {**draft, "quantity": 6}, "confirmation_token": token, "now": NOW})
    assert changed.json()["error"]["code"] == "confirmation_mismatch"
    apply(client, action("received", id=item, quantity=2))
    stale = client.post("/api/care/actions", json={"action": draft, "confirmation_token": token, "now": NOW})
    assert stale.json()["error"]["code"] == "confirmation_mismatch"
    assert next(row for row in client.get("/api/care/kit").json() if row["id"] == item)["balance"] == 2


def test_pending_task_can_be_selected_by_spoken_date(client):
    first = apply(client, action("followup_create", beneficiary_id=8, due="2026-12-01", place="PHC"))
    apply(client, action("followup_create", beneficiary_id=8, due="2026-12-03", place="PHC"))
    draft = interpret(client, "Sunita PHC follow-up mudichitten.")["care"]
    assert draft["field"] == "task"
    selected = resolve(client, draft, text="வர செவ்வாய்")
    assert selected["field"] is None and selected["action"]["id"] == first["id"]


def test_demo_kit_keeps_stock_movements_after_restart(client, tmp_path):
    from fastapi.testclient import TestClient

    from app.main import create_app

    rows = client.get("/api/care/kit").json()
    assert {row["name"]: (row["balance"], row["low"], row["batch"]) for row in rows} == {
        "ORS sachets": (30, False, "DEMO"),
        "Iron and folic acid tablets": (60, False, "DEMO"),
        "Digital thermometers": (2, True, "DEMO"),
    }
    ors = next(row for row in rows if row["name"] == "ORS sachets")
    apply(client, action("issued", id=ors["id"], quantity=1))
    with TestClient(create_app(data_dir=tmp_path)) as restarted:
        after = restarted.get("/api/care/kit").json()
        assert len(after) == 3
        assert next(row for row in after if row["id"] == ors["id"])["balance"] == 29
        ledger = restarted.get(f"/api/care/kit/{ors['id']}/movements").json()
        assert [(row["kind"], row["quantity"]) for row in ledger] == [("issued", 1), ("received", 30)]
