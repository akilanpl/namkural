import pytest

from app.numbers import normalize, parse_number


@pytest.mark.parametrize(("token", "value"), [
    ("7", 7), ("௭", 7), ("७", 7), ("ஏழு", 7), ("ezhu", 7), ("seven", 7),
    ("saat", 7), ("सात", 7), ("எட்டு", 8), ("aath", 8), ("moonu", 3), ("மூணு", 3),
    ("நாலு", 4), ("twelve", 12), ("banana", None),
])
def test_parse_number(token, value):
    assert parse_number(token) == value


def test_normalize_tamil_digits():
    assert normalize("௧௪ மாசம்") == "14 மாசம்"
