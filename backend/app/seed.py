import json
import sqlite3
from datetime import date, datetime, time, timedelta

from .config import IST
from .reminders import compute_reminders

BENEFICIARIES = (
    ("Lakshmi", "Lakshmi|Laxmi|லட்சுமி|லக்ஷ்மி|लक्ष्मी", "pregnant", "Pudur", "Murugan", "முருகன்|मुरुगन", 6),
    ("Lakshmi", "Lakshmi|Laxmi|லட்சுமி|லக்ஷ்மி|लक्ष्मी", "tb", "Melur", "Selvam", "செல்வம்|सेल्वम", None),
    ("Priya", "Priya|ப்ரியா|பிரியா|प्रिया", "newborn", "Pudur", "Karthik", "", 1),
    ("Meenakshi", "Meenakshi|மீனாட்சி|मीनाक्षी", "pregnant", "Melur", "Ravi", "", 4),
    ("Fatima", "Fatima|பாத்திமா|फातिमा", "pregnant", "Ward 5", "Imran", "", 8),
    ("Kavitha", "Kavitha|கவிதா|कविता", "child", "Pudur", "Suresh", "", 14),
    ("Rukmani", "Rukmani|ருக்மணி|रुक्मणी", "other", "Melur", "Gopal", "", None),
    ("Sunita", "Sunita|சுனிதா|सुनीता", "pregnant", "Ward 5", "Rajesh", "", 3),
)
VISITS = (
    (1, -21, "anc_visit", "iron_tablet", -14, "done"),
    (1, -14, "follow_up", "bp_check", -7, "done"),
    (1, -7, "anc_visit", "iron_tablet,calcium", 0, "open"),
    (2, -20, "follow_up", "tb_medicine", -10, "done"),
    (2, -10, "follow_up", "tb_medicine", -2, "open"),
    (3, -18, "immunisation", "bcg", -4, "open"),
    (4, -15, "anc_visit", "iron_tablet", -8, "done"),
    (4, -8, "anc_visit", "tt_injection", 3, "open"),
    (5, -12, "anc_visit", "bp_check,iron_tablet", -5, "open"),
    (5, -5, "anc_visit", "bp_check", 0, "open"),
    (6, -9, "immunisation", "mr_vaccine", 9, "open"),
    (7, -6, "follow_up", "bp_check", 6, "open"),
    (8, -3, "anc_visit", "iron_tablet,folic_acid", 4, "open"),
    (3, -2, "follow_up", "", 1, "open"),
)

KIT_SAMPLES = (
    ("ORS sachets", "sachets", 10, 30),
    ("Iron and folic acid tablets", "tablets", 20, 60),
    ("Digital thermometers", "units", 3, 2),
)


def seed_kit(conn: sqlite3.Connection, today: date) -> None:
    if conn.execute("SELECT 1 FROM kit_items LIMIT 1").fetchone():
        return

    timestamp = datetime.combine(today, time(10), IST).isoformat()
    for number, (name, unit, threshold, quantity) in enumerate(KIT_SAMPLES, 1):
        item_id = conn.execute(
            "INSERT INTO kit_items (name, unit, threshold, batch) VALUES (?, ?, ?, 'DEMO')",
            (name, unit, threshold),
        ).lastrowid
        key = f"seed-kit-receipt-{number}"
        event_id = conn.execute(
            """INSERT INTO care_events (idempotency_key, fingerprint, kind, entity_id, after_state, created_at)
               VALUES (?, ?, 'received', ?, ?, ?)""",
            (key, key, item_id, json.dumps({"id": item_id}), timestamp),
        ).lastrowid
        conn.execute(
            """INSERT INTO stock_movements (item_id, event_id, kind, quantity, moved_on, note)
               VALUES (?, ?, 'received', ?, ?, 'Sample opening stock')""",
            (item_id, event_id, quantity, today.isoformat()),
        )


def seed(conn: sqlite3.Connection, today: date) -> None:
    if conn.execute("SELECT 1 FROM beneficiaries LIMIT 1").fetchone():
        return

    for name, aliases, category, village, husband, husband_aliases, months in BENEFICIARIES:
        conn.execute(
            """INSERT INTO beneficiaries
               (name, aliases, category, village, husband_name, husband_aliases, gestation_or_age_months)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (name, json.dumps(aliases.split("|"), ensure_ascii=False), category, village, husband,
             json.dumps(husband_aliases.split("|") if husband_aliases else [], ensure_ascii=False), months),
        )

    for number, (person, offset, activity, services, next_offset, status) in enumerate(VISITS, 1):
        visit_date = today + timedelta(days=offset)
        due = today + timedelta(days=next_offset)
        visit_time = datetime.combine(visit_date, time(10), IST)
        done_at = datetime.combine(due, time(10), IST).isoformat() if status == "done" else None
        visit_id = conn.execute(
            """INSERT INTO visits
               (idempotency_key, beneficiary_id, visit_date, category, activity, services_given,
                next_visit_date, language, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, 'en', ?)""",
            (f"seed-V{number}", person, visit_date.isoformat(), BENEFICIARIES[person - 1][2],
             activity, json.dumps(services.split(",") if services else []), due.isoformat(), visit_time.isoformat()),
        ).lastrowid
        conn.execute(
            """INSERT INTO followups (visit_id, beneficiary_id, due_date, status, reminder_times, done_at)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (visit_id, person, due.isoformat(), status,
             json.dumps(compute_reminders(due, visit_time, filter_past=False)), done_at),
        )

    seed_kit(conn, today)
