import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path

from fastapi import Request

JSON_FIELDS = {"aliases", "husband_aliases", "services_given", "danger_signs", "reminder_times"}


@contextmanager
def connect(path: Path):
    conn = sqlite3.connect(path, timeout=15)
    try:
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys=ON")
        with conn:
            yield conn
    finally:
        conn.close()


def request_connection(request: Request):
    return connect(request.app.state.db_path)


def row_dict(row: sqlite3.Row | None):
    if row is None:
        return None
    return {
        key: json.loads(row[key]) if key in JSON_FIELDS else row[key]
        for key in row.keys()
    }


def list_beneficiaries(conn: sqlite3.Connection) -> list[dict]:
    return [row_dict(row) for row in conn.execute("SELECT * FROM beneficiaries ORDER BY id")]


def migrate_followups(conn: sqlite3.Connection):
    columns = {row["name"] for row in conn.execute("PRAGMA table_info(followups)")}
    if "referral_id" in columns:
        return
    # The legacy visit FK is mandatory and its status check excludes cancellation.
    # Rebuild in the startup transaction so existing rows and IDs survive intact.
    conn.execute("ALTER TABLE followups RENAME TO followups_previous")
    conn.execute("""CREATE TABLE followups (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        visit_id INTEGER REFERENCES visits(id),
        beneficiary_id INTEGER NOT NULL REFERENCES beneficiaries(id),
        due_date TEXT NOT NULL,
        place TEXT,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','cancelled')),
        reminder_times TEXT NOT NULL DEFAULT '[]',
        done_at TEXT,
        referral_id INTEGER UNIQUE REFERENCES referrals(id),
        programme TEXT
    )""")
    fields = "id, visit_id, beneficiary_id, due_date, place, status, reminder_times, done_at"
    conn.execute(f"INSERT INTO followups ({fields}) SELECT {fields} FROM followups_previous")
    conn.execute("DROP TABLE followups_previous")
