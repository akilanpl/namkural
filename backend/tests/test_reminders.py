from datetime import date, datetime

import pytest

from app.reminders import compute_reminders


@pytest.mark.parametrize(("day", "now_hour", "expected_days"), [
    (8, 10, [7, 8]), (3, 10, [3]), (2, 7, [2]), (2, 9, []),
])
def test_compute_reminders(day, now_hour, expected_days):
    now = datetime.fromisoformat(f"2026-12-02T{now_hour:02d}:00:00+05:30")
    expected = [f"2026-12-{day:02d}T08:00:00+05:30" for day in expected_days]
    assert compute_reminders(date(2026, 12, day), now) == expected
