from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.db import connect
from app.main import SCHEMA, create_app
from app.seed import seed
from test_voice_interpretation_regression import interpret

COUNSELLING = [
    "Innaiku Priya oda home visit panninen. Baby ku 3 months aaguthu. Exclusive breastfeeding pathi counselling kuduthen. Baby weight 5 kilos. Next visit two weeks la.",
    "இன்னைக்கு பிரியாவோட home visit பண்ணினேன். Babyக்கு 3 months ஆகுது. Exclusive breastfeeding பற்றி counselling கொடுத்தேன். Baby weight 5 kilos. Next visit two weeksல.",
    "இன்னைக்கு பிரியாவோட வீட்டுக்குப் போனேன். குழந்தைக்கு மூன்று மாதம் ஆகிறது. தாய்ப்பால் மட்டும் கொடுக்கச் சொல்லி ஆலோசனை வழங்கினேன். குழந்தையின் எடை ஐந்து கிலோ. இரண்டு வாரங்களுக்குப் பிறகு மீண்டும் சந்திக்க வேண்டும்.",
]


@pytest.mark.parametrize("text", COUNSELLING)
def test_complete_voice_priya_counselling(client, text):
    draft, = interpret(client, text)["drafts"]
    assert draft["beneficiary_id"] == 3
    assert draft["category"] == "newborn" and draft["field_provenance"]["category"] == "register"
    assert draft["activity"] == "counselling" and draft["gestation_or_age_months"] == 3
    assert draft["next_visit_date"] == "2026-12-16"
    assert draft["source_text"] == text and draft["missing"] == []
    assert draft["field_evidence"]["beneficiary"]["text"] in text
    assert set(draft["services_given"]) <= {"weight_check"}


@pytest.mark.parametrize("text", [
    "இன்னைக்கு பிரியாவோட home visit பண்ணோம்", "இன்னைக்கு பிரியாவுடன் home visit செய்தேன்",
    "பிரியாவுடைய home visit", "பிரியாவுக்கு ஆலோசனை", "Innaiku Priya oda home visit panninen",
    "Priya veetukku ponen", "இன்னைக்கு Priya-வோட home visit பண்ணோம்.", "Priyaவோட home visit",
])
def test_priya_alias_affixes_are_grounded(client, text):
    draft, = interpret(client, text)["drafts"]
    assert draft["beneficiary_id"] == 3 and "beneficiary" not in draft["missing"]


def test_unknown_tamil_household_is_not_reassigned(client):
    text = "இன்னைக்கு ரஞ்சிதாவோட வீட்டுக்குப் போனேன். குழந்தைக்கு மூன்று மாதம். ஆலோசனை வழங்கினேன்."
    draft, = interpret(client, text)["drafts"]
    assert draft["beneficiary_mention"] == "ரஞ்சிதா" and draft["beneficiary_id"] is None
    assert draft["activity"] == "counselling"
    unrelated, = interpret(client, "பிரியாசெல்வி home visit செய்தேன்")["drafts"]
    assert unrelated["beneficiary_id"] is None


def test_register_fallback_does_not_override_explicit_category_or_conflicts(client):
    draft, = interpret(client, "Priya is pregnant. Three months pregnant. Counselling given.")["drafts"]
    assert draft["category"] == "pregnant" and draft["field_provenance"]["category"] == "rules"
    draft, = interpret(client, "Priya. Baby is three months, actually four months. Counselling given.")["drafts"]
    assert draft["beneficiary_id"] == 3 and draft["activity"] == "counselling"
    assert draft["gestation_or_age_months"] is None and "gestation_or_age_months" in draft["field_conflicts"]


@pytest.mark.parametrize("with_date", [True, False])
def test_counselling_save_replay_and_link(client, visit_payload, confirm_visit, with_date):
    draft, = interpret(client, COUNSELLING[0])["drafts"]
    fields = ("beneficiary_id", "category", "activity", "services_given", "danger_signs",
              "gestation_or_age_months", "next_visit_date", "next_visit_place")
    payload = {**visit_payload, **{key: draft[key] for key in fields}, "transcript": draft["source_text"]}
    if not with_date:
        payload["next_visit_date"] = None
    assert client.post("/api/visits", json=payload).status_code == 409
    saved = client.post("/api/visits", json=confirm_visit(payload))
    assert saved.status_code == 201
    body = saved.json()
    assert body["visit"]["activity"] == "counselling" and body["visit"]["beneficiary_id"] == 3
    assert client.post("/api/visits", json=payload).json()["duplicate"] is True
    links = [r for r in client.get("/api/followups").json() if r["visit_id"] == body["visit"]["id"]]
    assert len(links) == int(with_date)
    if with_date:
        assert links[0]["activity"] == "counselling"


def test_counselling_migration_preserves_old_visits_and_foreign_keys(tmp_path):
    path = tmp_path / "namkural.db"
    with connect(path) as conn:
        conn.executescript(SCHEMA.read_text().replace(",'counselling'", ""))
        seed(conn, date(2026, 12, 2))
        conn.execute("UPDATE sqlite_sequence SET seq=50 WHERE name='visits'")
        snapshot = [tuple(row) for row in conn.execute("SELECT * FROM visits ORDER BY id")]
    for _ in range(2):
        with TestClient(create_app(tmp_path)) as client, connect(path) as conn:
            assert client.get("/api/health").status_code == 200
            assert [tuple(row) for row in conn.execute("SELECT * FROM visits ORDER BY id")] == snapshot
            assert conn.execute("SELECT seq FROM sqlite_sequence WHERE name='visits'").fetchone()[0] == 50
            assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
            assert "counselling" in conn.execute("SELECT sql FROM sqlite_master WHERE name='visits'").fetchone()[0]
