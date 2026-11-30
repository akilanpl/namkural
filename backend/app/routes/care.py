import json
import re
import sqlite3
from datetime import date, datetime
from hashlib import sha256
from typing import Annotated, Literal, get_args

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

from ..config import IST, request_clock
from ..db import request_connection, row_dict
from ..models import Place
from ..reminders import compute_reminders

router = APIRouter()

Action = Literal["followup_create", "followup_complete", "followup_reschedule", "followup_cancel",
                 "referral_create", "referral_status", "kit_item", "received", "issued", "adjusted", "discarded"]
Programme = Literal["maternal", "child", "immunisation", "tb", "ncd", "general", "referral", "kit"]
ReferralStatus = Literal["pending", "attended", "not_attended", "cancelled", "unknown"]
ID = Annotated[int, Field(gt=0, le=2**63 - 1)]
Short = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class CareAction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Action
    idempotency_key: Short
    id: ID | None = None
    beneficiary_id: ID | None = None
    due: date | None = None
    place: Place | None = None
    programme: Programme | None = None
    clinician: Short | None = None
    source: Literal["worker_observed", "beneficiary_reported", "clinician_reported", "reported_unspecified"] = "worker_observed"
    status: ReferralStatus | None = None
    name: Short | None = None
    unit: Short | None = None
    batch: Short | None = None
    expires_on: date | None = None
    threshold: int | None = Field(None, ge=0, le=1000000)
    quantity: int | None = Field(None, ge=-1000000, le=1000000)
    note: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=250)] | None = None

    @field_validator("programme", mode="before")
    @classmethod
    def normalize_programme(cls, value):
        return value if value is None or value in get_args(Programme) else "general"


class ActionRequest(BaseModel):
    action: CareAction
    now: datetime | None = None


class Approval(ActionRequest):
    approved: Literal[True]


class Execution(ActionRequest):
    confirmation_token: str | None = Field(None, max_length=128)


MOVES = {"received", "issued", "adjusted", "discarded"}
STOCK = """SELECT i.*, COALESCE(SUM(CASE WHEN m.kind IN ('issued','discarded')
            THEN -m.quantity ELSE m.quantity END),0) AS balance
            FROM kit_items i LEFT JOIN stock_movements m ON m.item_id=i.id"""


def bad(code: str, status: int = 422):
    raise HTTPException(status, detail=code)


def lookup(conn, sql, identifier):
    if identifier is None:
        bad("record_required")
    row = conn.execute(sql, (identifier,)).fetchone()
    if row is None:
        bad("record_not_found", 404)
    return row_dict(row)


def subject(conn, action, today):
    kind = action.kind
    if action.due is not None and action.due < today:
        bad("date_in_past")
    if kind in {"followup_create", "referral_create"}:
        lookup(conn, "SELECT id FROM beneficiaries WHERE id=?", action.beneficiary_id)
        if kind == "followup_create" and action.due is None:
            bad("date_required")
        if kind == "referral_create" and action.place is None:
            bad("facility_required")
    if kind in {"followup_complete", "followup_cancel", "followup_reschedule"}:
        row = lookup(conn, "SELECT * FROM followups WHERE id=?", action.id)
        if row["status"] != "open":
            bad("task_not_open", 409)
        if kind == "followup_reschedule" and action.due is None:
            bad("date_required")
        return row
    if kind == "referral_status":
        row = lookup(conn, "SELECT * FROM referrals WHERE id=?", action.id)
        if row["status"] == "cancelled":
            bad("referral_cancelled", 409)
        if action.status is None:
            bad("status_required")
        return row
    if kind == "kit_item":
        if not action.name or not action.unit:
            bad("name_and_unit_required")
    if kind in MOVES:
        row = lookup(conn, STOCK + " WHERE i.id=? GROUP BY i.id", action.id)
        if not action.quantity or (kind != "adjusted" and action.quantity < 0):
            bad("quantity_required")
        if kind in {"adjusted", "discarded"} and not action.note:
            bad("note_required")
        delta = -action.quantity if kind in {"issued", "discarded"} else action.quantity
        if row["balance"] + delta < 0:
            bad("insufficient_stock", 409)
        return row
    return None


def bound_to(action, state, today):
    # Bind the confirmation to the record snapshot as well as the requested change.
    relevant = state
    if action.kind in MOVES:
        relevant = {"id": state["id"], "balance": state["balance"]}
    data = {"action": action.model_dump(mode="json"), "state": relevant, "date": today.isoformat()}
    return sha256(json.dumps(data, sort_keys=True).encode()).digest()


def action_hash(action):
    return sha256(action.model_dump_json().encode()).hexdigest()


@router.get("/care/referrals")
def referrals(request: Request, beneficiary_id: ID | None = None):
    with request_connection(request) as conn:
        return [row_dict(row) for row in conn.execute("""
            SELECT r.*, f.due_date AS scheduled_on, b.name AS beneficiary_name, b.husband_name
              FROM referrals r JOIN beneficiaries b ON b.id=r.beneficiary_id
              LEFT JOIN followups f ON f.referral_id=r.id
             WHERE ? IS NULL OR r.beneficiary_id=?
             ORDER BY r.referred_on DESC,r.id DESC""", (beneficiary_id, beneficiary_id))]


@router.get("/care/kit")
def kit(request: Request):
    with request_connection(request) as conn:
        return [{**dict(row), "low": row["threshold"] is not None and row["balance"] < row["threshold"]}
                for row in conn.execute(STOCK + " GROUP BY i.id ORDER BY i.name, i.batch")]


@router.get("/care/kit/{item_id}/movements")
def movements(item_id: ID, request: Request):
    with request_connection(request) as conn:
        lookup(conn, "SELECT id FROM kit_items WHERE id=?", item_id)
        return [dict(row) for row in conn.execute(
            "SELECT id,kind,quantity,moved_on,note FROM stock_movements WHERE item_id=? ORDER BY id DESC", (item_id,))]


@router.get("/care/followups/{item_id}/history")
def history(item_id: ID, request: Request):
    with request_connection(request) as conn:
        lookup(conn, "SELECT id FROM followups WHERE id=?", item_id)
        return [{"kind": row["kind"], "at": row["created_at"],
                 "before": json.loads(row["before_state"]) if row["before_state"] else None,
                 "after": json.loads(row["after_state"])} for row in conn.execute(
                     "SELECT * FROM care_events WHERE kind LIKE 'followup_%' AND entity_id=? ORDER BY id", (item_id,))]


@router.post("/care/confirm")
def confirm(payload: Approval, request: Request, response: Response):
    today, _ = request_clock(datetime.now(IST), now=payload.now)
    with request_connection(request) as conn:
        previous = conn.execute("SELECT fingerprint FROM care_events WHERE idempotency_key=?",
                                (payload.action.idempotency_key,)).fetchone()
        if previous and previous["fingerprint"] != action_hash(payload.action):
            bad("idempotency_conflict", 409)
        if previous:
            token = None
        else:
            state = subject(conn, payload.action, today)
            token = request.app.state.confirmations.issue(bound_to(payload.action, state, today))
    response.headers["Cache-Control"] = "no-store"
    return {"confirmation_token": token}


def add_followup(conn, action, now, referral_id=None):
    return conn.execute(
        "INSERT INTO followups (beneficiary_id,due_date,place,reminder_times,referral_id,programme) VALUES (?,?,?,?,?,?)",
        (action.beneficiary_id, action.due.isoformat(), action.place, json.dumps(compute_reminders(action.due, now)),
         referral_id, "referral" if referral_id else action.programme),
    ).lastrowid


def execute(conn, action, state, now):
    kind = action.kind
    timestamp = now.isoformat()
    if kind == "followup_create":
        entity = add_followup(conn, action, now)
    elif kind == "referral_create":
        entity = conn.execute("""
            INSERT INTO referrals(beneficiary_id,destination,referred_on,expected_on,clinician,source,note,updated_at)
            VALUES (?,?,?,?,?,?,?,?)""", (action.beneficiary_id, action.place, now.date().isoformat(),
                action.due.isoformat() if action.due else None, action.clinician, action.source, action.note, timestamp),
        ).lastrowid
        if action.due:
            add_followup(conn, action, now, entity)
    elif kind == "followup_reschedule":
        entity = action.id
        conn.execute("UPDATE followups SET due_date=?,reminder_times=? WHERE id=?",
                     (action.due.isoformat(), json.dumps(compute_reminders(action.due, now)), entity))
    elif kind in {"followup_complete", "followup_cancel"}:
        entity = action.id
        completed = kind == "followup_complete"
        conn.execute("UPDATE followups SET status=?,done_at=?,reminder_times='[]' WHERE id=?",
                     ("done" if completed else "cancelled", timestamp if completed else None, entity))
    elif kind == "referral_status":
        entity = action.id
        conn.execute("UPDATE referrals SET status=?,attendance_source=?,updated_at=? WHERE id=?", (action.status, action.source, timestamp, entity))
        if action.status in {"attended", "cancelled"}:
            done = action.status == "attended"
            conn.execute("UPDATE followups SET status=?,done_at=?,reminder_times='[]' WHERE referral_id=? AND status='open'",
                         ("done" if done else "cancelled", timestamp if done else None, entity))
    elif kind == "kit_item":
        try:
            entity = conn.execute("INSERT INTO kit_items(name,unit,threshold,batch,expires_on) VALUES (?,?,?,?,?)",
                                  (action.name, action.unit, action.threshold, action.batch or "",
                                   action.expires_on.isoformat() if action.expires_on else None)).lastrowid
        except sqlite3.IntegrityError:
            bad("item_exists", 409)
    else:
        entity = action.id

    if kind.startswith("followup_"):
        latest = lookup(conn, "SELECT * FROM followups WHERE id=?", entity)
    elif kind.startswith("referral_"):
        latest = lookup(conn, "SELECT * FROM referrals WHERE id=?", entity)
    else:
        latest = {"id": entity}
    event = conn.execute("""INSERT INTO care_events
        (idempotency_key,fingerprint,kind,entity_id,before_state,after_state,created_at) VALUES (?,?,?,?,?,?,?)""",
        (action.idempotency_key, action_hash(action), kind, entity,
         json.dumps(state) if state is not None else None, json.dumps(latest), timestamp)).lastrowid
    if kind in MOVES:
        conn.execute("INSERT INTO stock_movements(item_id,event_id,kind,quantity,moved_on,note) VALUES (?,?,?,?,?,?)",
                     (entity, event, kind, action.quantity, now.date().isoformat(), action.note))
    return entity


@router.post("/care/actions", status_code=201)
def apply(payload: Execution, request: Request, response: Response):
    action = payload.action
    today, now = request_clock(datetime.now(IST), now=payload.now)
    with request_connection(request) as conn:
        conn.execute("BEGIN IMMEDIATE")
        original = conn.execute("SELECT * FROM care_events WHERE idempotency_key=?", (action.idempotency_key,)).fetchone()
        if original:
            if original["fingerprint"] != action_hash(action):
                bad("idempotency_conflict", 409)
            response.status_code = 200
            return {"id": original["entity_id"], "duplicate": True}
        state = subject(conn, action, today)
        with request.app.state.confirmations.authorize(payload.confirmation_token, bound_to(action, state, today)):
            entity = execute(conn, action, state, now)
            conn.commit()
        return {"id": entity, "duplicate": False}


class CareResolution(BaseModel):
    action: CareAction
    field: Literal["beneficiary", "task", "item", "date", "facility", "quantity", "note"]
    choice: ID | None = None
    candidates: list[ID] = Field(default_factory=list, max_length=100)
    text: str | None = Field(None, max_length=2000)
    today: date | None = None


def preview(conn, action, people, preferred_ids=None):
    def result(field=None, choices=None):
        person = next((p for p in people if p["id"] == action.beneficiary_id), None)
        who = " · ".join(filter(None, (person["name"], person["husband_name"]))) if person else None
        item = conn.execute("SELECT name,unit,batch FROM kit_items WHERE id=?", (action.id,)).fetchone() if action.kind in MOVES and action.id else None
        previous = conn.execute("SELECT due_date FROM followups WHERE id=?", (action.id,)).fetchone() if action.kind == "followup_reschedule" and action.id else None
        return {"action": action.model_dump(mode="json"), "field": field, "choices": choices or [],
                "previous_due": previous["due_date"] if previous else None,
                "subject": " · ".join(filter(None, (item["name"], item["unit"], item["batch"]))) if item else who}

    if action.kind in MOVES:
        if action.id is None:
            rows = conn.execute("SELECT id,name,unit,batch FROM kit_items ORDER BY name")
            return result("item", [{"id": row["id"], "label": " · ".join(filter(None, (row["name"], row["unit"], row["batch"])))}
                                   for row in rows if preferred_ids is None or row["id"] in preferred_ids])
        if action.quantity is None:
            return result("quantity")
        if action.kind in {"adjusted", "discarded"} and action.note is None:
            return result("note")
        return result()

    if action.beneficiary_id is None:
        return result("beneficiary", [{"id": p["id"], "label": " · ".join(filter(None, (p["name"], p["husband_name"])))}
                                      for p in people if preferred_ids and p["id"] in preferred_ids])

    if action.kind == "referral_create" and action.place is None:
        return result("facility")
    if action.kind in {"followup_create", "followup_reschedule"} and action.due is None:
        return result("date")
    if action.kind in {"followup_complete", "followup_reschedule", "followup_cancel", "referral_status"} and action.id is None:
        if action.kind == "referral_status":
            rows = list(conn.execute("""SELECT id, expected_on AS due_date, destination AS place
                FROM referrals WHERE beneficiary_id=? AND status IN ('pending','unknown','not_attended')
                AND (? IS NULL OR destination=?)""", (action.beneficiary_id, action.place, action.place)))
        else:
            rows = list(conn.execute("""SELECT id,due_date,place FROM followups
                WHERE beneficiary_id=? AND status='open' AND (? IS NULL OR place=?)
                ORDER BY due_date""", (action.beneficiary_id, action.place, action.place)))
        if len(rows) == 1:
            action.id = rows[0]["id"]
        else:
            return result("task", [{"id": row["id"], "label": " · ".join(filter(None, (row["due_date"], row["place"]))) or f"#{row['id']}"}
                                   for row in rows])
    return result()


def quantity_from(text):
    from ..numbers import TOKEN_RE, parse_number

    tokens = TOKEN_RE.findall(text)
    units = {"thirteen": 13, "fourteen": 14, "fifteen": 15, "sixteen": 16, "seventeen": 17,
             "eighteen": 18, "nineteen": 19, "இருபது": 20, "முப்பது": 30}
    tens = {"twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60,
            "seventy": 70, "eighty": 80, "ninety": 90}
    found = []
    index = 0
    while index < len(tokens):
        token = tokens[index]
        value = parse_number(token)
        if value is None:
            value = units.get(token, tens.get(token))
        if token in tens and index + 1 < len(tokens):
            tail = parse_number(tokens[index + 1])
            if tail is not None and 1 <= tail <= 9:
                value += tail
                index += 1
        if value is not None:
            found.append(value)
        index += 1
    if len(found) != 1 or not 0 < found[0] <= 1000000:
        return None
    return -found[0] if re.search(r"(?:^|\s)-\d|\bminus\b", text) else found[0]


def identify(text, people):
    from ..extractor import mentions, resolve

    found = mentions(text, people, prefer_full_alias=True)
    person, _, ambiguous = resolve({p["id"]: p for p in people}, found, text, None, None, True)
    return person, [candidate.id for candidate in ambiguous.get("beneficiary", [])]


def place_from(text):
    from ..lexicon import PLACES, matches

    return next((place for _, place, _ in matches(text, PLACES)), None)


def reported_clinician(transcript):
    match = re.search(r"\b(?:Dr\.?|Doctor)\s+([^\W\d_]+)", transcript or "", re.IGNORECASE)
    return match[0][:100] if match else None


def voice_action(conn, transcript, today, people):
    from uuid import uuid4

    from ..dates import find_dates
    from ..numbers import normalize

    text = normalize(transcript)
    # A described household visit keeps its original visit workflow.
    visit = re.search(r"\b(?:visited|veetukku|veetuku|household visit)\b|வீட்டுக்குப்|வீட்டுக்கு", text)
    followup = re.search(r"\bfollow[ -]?up\b|தொடர் வருகை|ஃபாலோ|फ़ॉलो[ -]?अप|फॉलो[ -]?अप", text)
    negated = re.search(r"\b(?:not|never|didn't|did not|illa|illai)\b|இல்லை|வில்லை", text)
    stock_context = re.search(r"\b(?:stock|kit|packets?|boxes?|units?|phc)\b|கையிருப்பு|பாக்கெட்", text)
    kind = None
    if stock_context and not negated:
        for movement, pattern in (
            ("adjusted", r"\badjust(?:ed|ment)?\b|சரிசெய்"),
            ("discarded", r"\b(?:discard(?:ed)?|expired stock)\b|கழித்தேன்"),
            ("issued", r"\bissu(?:e|ed)\b|இஷ்யூ"),
            ("received", r"\b(?:received|receipt|vandhuchu|vanthuchu)\b|வந்தது|பெற்றேன்"),
        ):
            if re.search(pattern, text):
                kind = movement
                break
    place = place_from(text)
    clinician = None
    if kind is None and not visit:
        if not negated and re.search(r"\b(?:reschedule|change|move)\b|தேதியை மாற்று|तारीख बदल", text) and (followup or place):
            kind = "followup_reschedule"
        elif not negated and followup and re.search(r"\b(?:cancel|cancelled)\b|ரத்து|रद्द", text):
            kind = "followup_cancel"
        elif not negated and re.search(r"\b(?:remind|reminder|schedule)\b|நினைவூட்டு|याद दिला|रिमाइंडर", text):
            kind = "followup_create"
        elif not negated and followup and re.search(r"\b(?:completed|done|finished|mudichitten|mudichen)\b|\bcomplete\s+(?:aayiduchu|aiduchu|ஆகிடுச்சு|ஆயிடுச்சு)(?=[\s.!?,;]|$)|முடித்தேன்|முடிச்சிட்டேன்|पूरा (?:किया|हुआ)", text):
            kind = "followup_complete"
        elif place and (re.search(r"\b(?:did not attend|did not go)\b", text) or (not negated and re.search(r"\b(?:poittanga|went|attended)\b|சென்றார்|போயிட்டாங்க", text))):
            kind = "referral_status"
        elif not negated and re.search(r"\b(?:refer|referred|referral)\b|பரிந்துரை", text):
            kind = "referral_create"
            clinician = reported_clinician(transcript)
    if kind is None:
        return None

    action = CareAction(kind=kind, idempotency_key=uuid4().hex)
    if kind in MOVES:
        action.quantity = quantity_from(text)
        if action.quantity is not None and kind != "adjusted" and action.quantity < 0:
            action.quantity = None
        note = re.search(r"\b(?:because|reason)\s+(.+)", transcript, re.IGNORECASE)
        if note:
            action.note = note[1][:250]
        hits = [row["id"] for row in conn.execute("SELECT id,name FROM kit_items")
                if re.search(r"(?<!\w)" + re.escape(normalize(row["name"])) + r"(?!\w)", text)]
        if len(hits) == 1:
            action.id = hits[0]
        return preview(conn, action, people, hits or None)
    person, candidates = identify(text, people)
    if person:
        action.beneficiary_id = person["id"]
    action.place = place
    if kind in {"followup_create", "followup_reschedule", "referral_create"}:
        _, action.due = find_dates(text, today)
        if action.due is None and re.search(r"\btoday\b|இன்று|இன்னிக்கு", text) and kind != "referral_create":
            action.due = today
    if kind == "referral_create":
        action.clinician = clinician
        if clinician:
            action.source = "clinician_reported"
    if kind == "referral_status":
        action.status = "not_attended" if negated else "attended"
        action.source = "beneficiary_reported" if re.search(r"\b(?:she said|he said|reported)\b|சொன்னார்", text) else "reported_unspecified"
    return preview(conn, action, people, candidates)


@router.post("/care/resolve")
def resolve_answer(payload: CareResolution, request: Request):
    from ..dates import find_dates
    from ..db import list_beneficiaries
    from ..numbers import normalize

    action = payload.action
    text = normalize(payload.text or "")
    today, _ = request_clock(datetime.now(IST), payload.today)
    candidates = None
    with request_connection(request) as conn:
        people = list_beneficiaries(conn)
        if payload.field == "beneficiary":
            from ..extractor import best_matches, identity_tokens

            scoped = [person for person in people if not payload.candidates or person["id"] in payload.candidates]
            person, candidates = identify(text, scoped)
            if not person and payload.candidates:
                spouses = [p for p in scoped if best_matches(identity_tokens(text),
                    [name for name in (p["husband_name"], *p["husband_aliases"]) if name]) == 1]
                if len(spouses) == 1:
                    person = spouses[0]
            selected = payload.choice or (person["id"] if person else None)
            if selected and payload.candidates and selected not in payload.candidates:
                bad("record_not_found", 404)
            candidates = candidates or payload.candidates
            if selected:
                action.beneficiary_id = lookup(conn, "SELECT id FROM beneficiaries WHERE id=?", selected)["id"]
        elif payload.field == "item":
            hits = [item["id"] for item in conn.execute("SELECT id,name FROM kit_items")
                    if text and re.search(r"(?<!\w)" + re.escape(normalize(item["name"])) + r"(?!\w)", text)]
            selected = payload.choice or (hits[0] if len(hits) == 1 else None)
            if selected:
                action.id = lookup(conn, "SELECT id FROM kit_items WHERE id=?", selected)["id"]
            candidates = hits or None
        elif payload.field == "task":
            options = preview(conn, action, people)["choices"]
            if payload.choice:
                if not any(option["id"] == payload.choice for option in options):
                    bad("record_not_found", 404)
                action.id = payload.choice
            else:
                _, date_choice = find_dates(text, today)
                place_choice = place_from(text)
                hits = [option for option in options
                        if (date_choice is None or option["label"].startswith(date_choice.isoformat()))
                        and (place_choice is None or option["label"].endswith(place_choice))]
                if (date_choice or place_choice) and len(hits) == 1:
                    action.id = hits[0]["id"]
        elif payload.field == "date":
            _, action.due = find_dates(text, today)
        elif payload.field == "quantity":
            quantity = quantity_from(text)
            if quantity and (quantity > 0 or action.kind == "adjusted"):
                action.quantity = quantity
        elif payload.field == "facility":
            action.place = place_from(text)
        elif payload.field == "note" and text:
            action.note = payload.text[:250].strip()
        return preview(conn, action, people, candidates)
