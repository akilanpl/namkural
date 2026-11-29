from datetime import date, datetime, time, timedelta

from .config import IST


def compute_reminders(due: date, now: datetime, filter_past: bool = True) -> list[str]:
    if now.tzinfo is None:
        now = now.replace(tzinfo=IST)
    days = [due - timedelta(days=1), due] if due > date.min else [due]
    times = [datetime.combine(day, time(8), IST) for day in days]
    return [stamp.isoformat() for stamp in times if not filter_past or stamp > now]
