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


def migrate_visit_activities(conn: sqlite3.Connection, schema: str):
    current = conn.execute("SELECT sql FROM sqlite_master WHERE name='visits'").fetchone()
    if current is None or "'counselling'" in current["sql"]:
        return
    # SQLite cannot alter a CHECK constraint in place. Keep the original table
    # name for inbound foreign keys and validate every reference before commit.
    definition = schema.split("CREATE TABLE IF NOT EXISTS visits (", 1)[1].split("\n);", 1)[0]
    conn.execute("PRAGMA foreign_keys=OFF")
    try:
        conn.execute("BEGIN IMMEDIATE")
        current = conn.execute("SELECT sql FROM sqlite_master WHERE name='visits'").fetchone()
        if "'counselling'" in current["sql"]:
            conn.commit()
            return
        sequence = conn.execute("SELECT seq FROM sqlite_sequence WHERE name='visits'").fetchone()
        conn.execute("CREATE TABLE visits_migration (" + definition + "\n)")
        columns = [row["name"] for row in conn.execute("PRAGMA table_info(visits)")]
        column_sql = ", ".join('"' + column.replace('"', '""') + '"' for column in columns)
        conn.execute(f"INSERT INTO visits_migration ({column_sql}) SELECT {column_sql} FROM visits")
        conn.execute("DROP TABLE visits")
        conn.execute("ALTER TABLE visits_migration RENAME TO visits")
        if sequence:
            if not conn.execute("UPDATE sqlite_sequence SET seq=max(seq,?) WHERE name='visits'", (sequence[0],)).rowcount:
                conn.execute("INSERT INTO sqlite_sequence(name,seq) VALUES ('visits',?)", (sequence[0],))
        if conn.execute("PRAGMA foreign_key_check").fetchone():
            raise RuntimeError("Visit migration failed foreign-key verification")
        conn.commit()
    except BaseException:
        conn.rollback()
        raise
    finally:
        conn.execute("PRAGMA foreign_keys=ON")
