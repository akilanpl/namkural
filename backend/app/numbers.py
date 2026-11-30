import re
import unicodedata

DIGITS = str.maketrans("௦௧௨௩௪௫௬௭௮௯०१२३४५६७८९", "01234567890123456789")
NUMBER_WORDS = (
    "zero",
    "one ஒன்று ஒன்னு ஒண்ணு onnu एक ek",
    "two இரண்டு ரெண்டு rendu दो do",
    "three மூன்று மூணு moonu munu तीन teen",
    "four நான்கு நாலு naalu nalu चार char",
    "five ஐந்து அஞ்சு anju पाँच पांच paanch panch",
    "six ஆறு aaru छह chhe chheh",
    "seven ஏழு ezhu yezhu सात saat",
    "eight எட்டு ettu आठ aath",
    "nine ஒன்பது ஒம்பது onbadhu ombodhu नौ nau",
    "ten பத்து pathu padhu दस das",
    "eleven பதினொன்று ग्यारह gyarah",
    "twelve பன்னிரண்டு बारह barah",
)
WORDS = {word: value for value, group in enumerate(NUMBER_WORDS) for word in group.split()}
UNITS = {
    "month": "month months மாசம் மாதம் மாத maasam masam maatham mahine mahina महीने महीना",
    "week": "week weeks வாரம் வாரத்தில் வாரத்துல வாரங்களுக்கு வாரங்களுக்குப் vaaram hafte hafta हफ्ते हफ्ता सप्ताह",
    "day": "day days நாள் நாளில் நாள்ல naal naalil din दिन",
}
UNIT_KIND = {unit: kind for kind, units in UNITS.items() for unit in units.split()}
TOKEN = r"[^\W_]|[\u0900-\u0903\u093a-\u094f\u0951-\u0957\u0962-\u0963\u0b82\u0bbe-\u0bcd\u0bd7]"
TOKEN_RE = re.compile(f"(?:{TOKEN})+")
BOUNDARY_LEFT = f"(?<!{TOKEN})"
BOUNDARY_RIGHT = f"(?!{TOKEN})"


def alternatives(words) -> str:
    return "|".join(re.escape(word) for word in sorted(words, key=len, reverse=True))


QUANTITY = re.compile(
    BOUNDARY_LEFT + rf"(?P<number>[0-9]+|{alternatives(WORDS)})(?:st|nd|rd|th|வது)?"
    rf"[ -]?(?P<unit>{alternatives(UNIT_KIND)})(?P<locative>-?ல)?" + BOUNDARY_RIGHT
)


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFC", text)
    text = re.sub("[\u200b-\u200d\ufeff]", "", text).translate(DIGITS)
    text = re.sub(r"(?<=[a-z])['’]s\b", "", text.lower())
    return " ".join(text.split())


def parse_number(token: str) -> int | None:
    token = normalize(token)
    if re.fullmatch(r"[0-9]+", token):
        try:
            return int(token)
        except ValueError:
            return None
    return WORDS.get(token)


def quantities(text: str):
    for match in QUANTITY.finditer(text):
        value = parse_number(match["number"])
        if value is not None:
            yield match, value, UNIT_KIND[match["unit"]]
