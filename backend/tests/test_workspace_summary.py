from datetime import datetime

from app.config import IST
from app.db import connect


def test_summary_matches_database_and_reports_empty_inventory(client):
    response = client.get("/api/workspace-summary")
    assert response.status_code == 200
    with connect(client.app.state.db_path) as conn:
        today = datetime.now(IST).date().isoformat()
        assert response.json() == {
            "visits": conn.execute("SELECT count(*) FROM visits").fetchone()[0],
            "beneficiaries": conn.execute("SELECT count(*) FROM beneficiaries").fetchone()[0],
            "completed": 4,
            "pending": 10,
            "overdue": conn.execute(
                "SELECT count(*) FROM followups WHERE status='open' AND due_date < ?", (today,)
            ).fetchone()[0],
            "referrals": 0,
            "attended": 0,
            "referral_pending": 0,
            "kit": 0,
            "low": 0,
        }
