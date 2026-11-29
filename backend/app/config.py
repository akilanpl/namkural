import os
from datetime import date, datetime
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")


def enabled(name: str) -> bool:
    return os.getenv(name, "").lower() == "true"


def request_clock(
    clock: datetime, today: date | None = None, now: datetime | None = None
) -> tuple[date, datetime]:
    if not enabled("ALLOW_TIME_OVERRIDE"):
        return clock.date(), clock
    if now is not None:
        clock = now.replace(tzinfo=IST) if now.tzinfo is None else now.astimezone(IST)
    elif today is not None:
        clock = datetime.combine(today, clock.time(), IST)
    return today or clock.date(), clock
