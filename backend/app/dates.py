from calendar import monthrange
from datetime import date, timedelta

from .lexicon import matches
from .numbers import TOKEN_RE, normalize, quantities

RELATIVE = {
    1: "tomorrow|நாளை|நாளைக்கு|naalai|naalaikku|naalaiku|nalaiku|kal|कल",
    2: "day after tomorrow|நாளை மறுநாள்|நாளன்னிக்கு|parso|parson|परसों",
    7: "next week|அடுத்த வாரம்|அடுத்த வாரத்துல|adutha vaaram|agle hafte|agle hafte mein|अगले हफ्ते",
    -1: "yesterday|நேத்து|நேற்று|nethu|netru",
}
WEEKDAYS = {
    0: "monday|திங்கள்|திங்கட்கிழமை|thingal|somvar|सोमवार",
    1: "tuesday|செவ்வாய்|செவ்வாய்க்கிழமை|sevvai|mangalvar|मंगलवार",
    2: "wednesday|புதன்|புதன்கிழமை|budhan|budhvar|बुधवार",
    3: "thursday|வியாழன்|வியாழக்கிழமை|viyazhan|guruvar|veervar|गुरुवार|बृहस्पतिवार",
    4: "friday|வெள்ளி|வெள்ளிக்கிழமை|velli|shukravar|शुक्रवार",
    5: "saturday|சனி|சனிக்கிழமை|sani|shanivar|शनिवार",
    6: "sunday|ஞாயிறு|ஞாயிற்றுக்கிழமை|gnayiru|njayiru|ravivar|रविवार",
}
WEEKDAY_PHRASES = {f"weekday-{day}": words for day, words in WEEKDAYS.items()}
DATE_PHRASES = {**RELATIVE, **WEEKDAY_PHRASES, "next-month": "next month|அடுத்த மாதம்|adutha maasam|अगले महीने"}
PAST = set(normalize("ago back முன் pehle पहले").split())
AFTER = set(normalize("baad बाद பிறகு la கழிச்சு kalichu").split())
TAMIL_UNITS = set("வாரம் வாரத்தில் வாரத்துல வாரங்களுக்கு வாரங்களுக்குப் நாள் நாளில் நாள்ல".split())


def find_dates(text: str, today: date) -> tuple[date | None, date | None]:
    text = normalize(text)
    visit = None
    future = []
    for match, kind, _ in matches(text, DATE_PHRASES, WEEKDAY_PHRASES):
        if kind == -1:
            if today > date.min:
                visit = today - timedelta(days=1)
            continue
        if kind == "next-month":
            year, month = (today.year + 1, 1) if today.month == 12 else (today.year, today.month + 1)
            if year <= date.max.year:
                future.append((match.start(), date(year, month, min(today.day, monthrange(year, month)[1]))))
            continue
        if isinstance(kind, str):
            weekday = int(kind[-1])
            kind = (weekday - today.weekday()) % 7 or 7
        if kind <= (date.max - today).days:
            future.append((match.start(), today + timedelta(days=kind)))

    for match, value, unit in quantities(text):
        if unit == "month" or value == 0:
            continue
        before = TOKEN_RE.findall(text[:match.start()])
        after = TOKEN_RE.findall(text[match.end():])[:2]
        if PAST.intersection(after):
            continue
        if not (
            (before and before[-1] in {"in", "after"})
            or (after and after[0] in AFTER)
            or match["locative"] is not None
            or match["unit"] in TAMIL_UNITS
            or (match["unit"] == "naal" and after[:1] == ["la"])
        ):
            continue
        days = value * (7 if unit == "week" else 1)
        if days <= (date.max - today).days:
            future.append((match.start(), today + timedelta(days=days)))

    return visit, max(future)[1] if future else None
