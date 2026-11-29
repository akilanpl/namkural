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
