import json
import sqlite3
from datetime import date, datetime
from typing import get_args

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from ..config import IST, request_clock
from ..confirmation import fingerprint
from ..db import request_connection, row_dict
from ..models import (
    FOLLOW_UP_ACTIVITIES, Activity, Category, DangerSign, Language, Place, Service, VisitRequest,
)
from ..reminders import compute_reminders
from .care import reported_clinician

router = APIRouter()


def validation_error(missing: list[str], invalid: dict[str, str]) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={"error": {"code": "validation_failed", "missing": missing, "invalid": invalid}},
    )


def validate(payload: VisitRequest, existing, today: date, visit_date: date, category: str | None):
    missing = []
    invalid = {}
    if payload.beneficiary_id is not None and payload.create_beneficiary is not None:
        invalid["beneficiary"] = "provide_one"
    elif payload.beneficiary_id is None and payload.create_beneficiary is None:
        missing.append("beneficiary")
    elif payload.beneficiary_id is not None and existing is None:
        invalid["beneficiary_id"] = "not_found"

    if payload.activity is None:
        missing.append("activity")
    if payload.activity in FOLLOW_UP_ACTIVITIES and payload.next_visit_date is None:
        missing.append("next_visit_date")
    if payload.next_visit_date is not None and payload.next_visit_date <= visit_date:
        invalid["next_visit_date"] = "must_be_after_visit_date"
    if visit_date > today:
        invalid["visit_date"] = "in_future"
    elif (today - visit_date).days > 30:
        invalid["visit_date"] = "too_old"

    months = payload.gestation_or_age_months
    low, high = (1, 10) if category == "pregnant" else (0, 60)
    if months is not None and not low <= months <= high:
        invalid["gestation_or_age_months"] = "out_of_range"

    fields = (
        ("category", [payload.category], Category),
        ("activity", [payload.activity], Activity),
        ("next_visit_place", [payload.next_visit_place], Place),
        ("language", [payload.language], Language),
        ("services_given", payload.services_given, Service),
        ("danger_signs", payload.danger_signs, DangerSign),
    )
    for field, values, enum in fields:
        if any(value is not None and value not in get_args(enum) for value in values):
            invalid[field] = "unknown_value"
    if payload.create_beneficiary is not None and payload.create_beneficiary.category not in get_args(Category):
        invalid["create_beneficiary.category"] = "unknown_value"
    return missing, invalid


def resolve_visit(conn, payload: VisitRequest):
    person_id = payload.beneficiary_id
    existing = None
    if person_id is not None and 0 < person_id <= 2**63 - 1:
        existing = conn.execute("SELECT * FROM beneficiaries WHERE id = ?", (person_id,)).fetchone()
    category = payload.category
    if category is None:
        if existing is not None:
            category = existing["category"]
        elif payload.create_beneficiary is not None:
            category = payload.create_beneficiary.category
    return existing, category


def saved_response(conn: sqlite3.Connection, visit, duplicate: bool) -> JSONResponse:
    followup = conn.execute("SELECT id, visit_id, beneficiary_id, due_date, place, status, reminder_times, done_at FROM followups WHERE visit_id = ?", (visit["id"],)).fetchone()
    return JSONResponse(
        status_code=200 if duplicate else 201,
        content={"duplicate": duplicate, "visit": row_dict(visit), "followup": row_dict(followup)},
    )


@router.post("/visits", status_code=201)
def save_visit(payload: VisitRequest, request: Request):
    today, now = request_clock(datetime.now(IST), payload.today, payload.now)
    visit_date = payload.visit_date or today
    with request_connection(request) as conn:
        # Reserve the write transaction before checking the key so concurrent retries
        # always read the committed original instead of attempting a second insert.
        conn.execute("BEGIN IMMEDIATE")
        original = conn.execute(
            "SELECT * FROM visits WHERE idempotency_key = ?", (payload.idempotency_key,)
        ).fetchone()
        if original is not None:
            return saved_response(conn, original, duplicate=True)

        existing, category = resolve_visit(conn, payload)
        missing, invalid = validate(payload, existing, today, visit_date, category)
        if missing or invalid:
            return validation_error(missing, invalid)

        bound = fingerprint(payload, visit_date, category)
        with request.app.state.confirmations.authorize(payload.confirmation_token, bound):
            response = insert_visit(conn, payload, visit_date, category, now)
            conn.commit()
        return response


def insert_visit(conn, payload: VisitRequest, visit_date: date, category: str, now: datetime):
    person_id = payload.beneficiary_id
    new_person = payload.create_beneficiary
    if new_person is not None:
        person_id = conn.execute(
            "INSERT INTO beneficiaries (name, category, village, aliases) VALUES (?, ?, ?, ?)",
            (new_person.name, new_person.category, new_person.village,
             json.dumps([new_person.name], ensure_ascii=False)),
        ).lastrowid

    due = payload.next_visit_date
    due_text = due.isoformat() if due else None
    visit_id = conn.execute(
        """INSERT INTO visits
           (idempotency_key, beneficiary_id, visit_date, category, activity, services_given,
            danger_signs, gestation_or_age_months, next_visit_date, next_visit_place,
            transcript, language, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (payload.idempotency_key, person_id, visit_date.isoformat(), category, payload.activity,
         json.dumps(payload.services_given), json.dumps(payload.danger_signs),
         payload.gestation_or_age_months, due_text, payload.next_visit_place,
         payload.transcript, payload.language, now.isoformat()),
    ).lastrowid

    referral_id = None
    if payload.activity == "referral" and payload.next_visit_place:
        clinician = reported_clinician(payload.transcript)
        referral_id = conn.execute(
            """INSERT INTO referrals (visit_id, beneficiary_id, destination, referred_on, expected_on, clinician, source, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (visit_id, person_id, payload.next_visit_place, visit_date.isoformat(), due_text, clinician,
             "clinician_reported" if clinician else "worker_observed", now.isoformat()),
        ).lastrowid
    if due is not None:
        conn.execute(
            """INSERT INTO followups (visit_id, beneficiary_id, due_date, place, reminder_times, referral_id)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (visit_id, person_id, due_text, payload.next_visit_place,
             json.dumps(compute_reminders(due, now)), referral_id),
        )
    if payload.gestation_or_age_months is not None:
        conn.execute(
            "UPDATE beneficiaries SET gestation_or_age_months = ? WHERE id = ?",
            (payload.gestation_or_age_months, person_id),
        )
    visit = conn.execute("SELECT * FROM visits WHERE id = ?", (visit_id,)).fetchone()
    return saved_response(conn, visit, duplicate=False)
