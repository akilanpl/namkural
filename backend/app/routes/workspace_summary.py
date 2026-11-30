from datetime import datetime

from fastapi import APIRouter, Request

from ..config import IST
from ..db import request_connection

router = APIRouter()


@router.get("/workspace-summary")
def workspace_summary(request: Request):
    today = datetime.now(IST).date().isoformat()
    with request_connection(request) as conn:
        row = conn.execute(
            """WITH balances AS (
                SELECT i.id, i.threshold,
                    COALESCE(SUM(CASE WHEN m.kind IN ('issued', 'discarded')
                                     THEN -m.quantity ELSE m.quantity END), 0) AS balance
                FROM kit_items i LEFT JOIN stock_movements m ON m.item_id = i.id
                GROUP BY i.id
            )
            SELECT
              (SELECT count(*) FROM visits) AS visits,
              (SELECT count(*) FROM beneficiaries) AS beneficiaries,
              (SELECT count(*) FROM followups WHERE status = 'done') AS completed,
              (SELECT count(*) FROM followups WHERE status = 'open') AS pending,
              (SELECT count(*) FROM followups WHERE status = 'open' AND due_date < ?) AS overdue,
              (SELECT count(*) FROM referrals) AS referrals,
              (SELECT count(*) FROM referrals WHERE status = 'attended') AS attended,
              (SELECT count(*) FROM referrals WHERE status = 'pending') AS referral_pending,
              (SELECT count(*) FROM balances) AS kit,
              (SELECT count(*) FROM balances WHERE threshold IS NOT NULL AND balance < threshold) AS low
            """,
            (today,),
        ).fetchone()
        return dict(row)
