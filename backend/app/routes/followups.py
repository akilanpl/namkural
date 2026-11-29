from datetime import date, datetime
from typing import Literal

from fastapi import APIRouter, Request

from ..config import IST, request_clock
from ..db import request_connection, row_dict

router = APIRouter()
Status = Literal["all", "open", "done", "cancelled", "overdue", "due_today", "upcoming"]


@router.get("/followups")
def followups(request: Request, status: Status = "all", today: date | None = None):
    today, _ = request_clock(datetime.now(IST), today)
    with request_connection(request) as conn:
        rows = conn.execute(
            """SELECT f.id, f.visit_id, f.beneficiary_id, b.name AS beneficiary_name,
                      COALESCE(v.activity, CASE WHEN f.referral_id IS NULL THEN 'follow_up' ELSE 'referral' END) AS activity,
                      f.due_date, f.place, f.status, f.reminder_times,
                      COALESCE(v.danger_signs, '[]') AS danger_signs,
                      f.referral_id, b.husband_name,
                      COALESCE(f.programme, CASE
                        WHEN f.referral_id IS NOT NULL OR v.activity = 'referral' THEN 'referral'
                        WHEN v.activity = 'immunisation' THEN 'immunisation'
                        WHEN COALESCE(v.category,b.category) = 'pregnant' THEN 'maternal'
                        WHEN COALESCE(v.category,b.category) IN ('child','newborn') THEN 'child'
                        WHEN COALESCE(v.category,b.category) = 'tb' THEN 'tb'
                        ELSE 'general' END) AS programme,
                      CASE WHEN f.status IN ('done','cancelled') THEN f.status
                           WHEN f.due_date < :today THEN 'overdue'
                           WHEN f.due_date = :today THEN 'due_today'
                           ELSE 'upcoming' END AS bucket
               FROM followups f
               JOIN beneficiaries b ON b.id = f.beneficiary_id
               LEFT JOIN visits v ON v.id = f.visit_id
               WHERE :status = 'all' OR f.status = :status OR bucket = :status
               ORDER BY f.due_date, f.id""",
            {"today": today.isoformat(), "status": status},
        )
        return [row_dict(row) for row in rows]
