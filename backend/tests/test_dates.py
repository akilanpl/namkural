from datetime import date

import pytest

from app.dates import find_dates
from conftest import TODAY


@pytest.mark.parametrize(("text", "next_day"), [
    ("tomorrow", 3), ("நாளை", 3), ("naalaikku", 3), ("kal", 3), ("कल", 3),
    ("day after tomorrow", 4), ("நாளை மறுநாள்", 4), ("parso", 4), ("परसों", 4),
    ("next Tuesday", 8), ("Tuesday", 8), ("வர செவ்வாய்", 8), ("செவ்வாய்க்கிழமை", 8),
    ("agle Friday", 4), ("शुक्रवार", 4), ("Wednesday", 9), ("Thursday", 3),
    ("Monday", 7), ("somvar", 7), ("next week", 9), ("அடுத்த வாரம்", 9),
    ("agle hafte", 9), ("in 2 weeks", 16), ("இரண்டு வாரத்துல", 16), ("2 hafte baad", 16),
    ("in 4 weeks", 30), ("in 3 days", 5), ("5 din baad", 7), ("after ten days", 12),
])
def test_future_date(text, next_day):
    assert find_dates(text, TODAY) == (None, date(2026, 12, next_day))


@pytest.mark.parametrize("text", ["yesterday", "நேத்து", "nethu"])
def test_visit_date(text):
    assert find_dates(text, TODAY) == (date(2026, 12, 1), None)


@pytest.mark.parametrize("text", ["2 days ago", "hello"])
def test_no_date(text):
    assert find_dates(text, TODAY) == (None, None)
