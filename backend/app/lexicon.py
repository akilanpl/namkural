import re

from .numbers import BOUNDARY_LEFT, normalize

# All Tamil and Hindi lists, including transliterations, NEED NATIVE REVIEW.
CATEGORIES = {
    "tb": "tb|dots|tuberculosis|காசநோய்|டிபி|டி.பி|तपेदिक|क्षयरोग|टीबी",
    "newborn": "newborn|new born|நியூபார்ன்|பச்சிளம்|பச்சக்குழந்தை|பிறந்த குழந்தை|navjaat|नवजात",
    "pregnant": "pregnant|pregnancy|anc|antenatal|கர்ப்ப|garbhvati|garbhwati|गर्भ",
    "child": "child|toddler|kid|bachcha|bacha|बच्चा|बच्ची",
}
ACTIVITIES = {
    "counselling": "counselling|counseling|counselled|counseled|counsel panninen|counselling kuduthen|ஆலோசனை|ஆலோசனை வழங்கினேன்|ஆலோசனை கொடுத்தேன்|परामर्श",
    "referral": "referred|refer|referral|பரிந்துரை|அனுப்பினேன்|அனுப்பி|रेफर|रेफ़र|भेजा|bheja",
    "immunisation": "vaccine|vaccination|immunisation|immunization|தடுப்பூசி|टीका|टीकाकरण|lagwaya|लगवाया",
    "follow_up": "follow-up|follow–up|follow up|followup|தொடர் பார்வை|தொடர் வருகை|ஃபாலோ அப்|ஃபாலோஅப்|फॉलो अप|फॉलोअप",
    "anc_visit": "anc|antenatal",
    "awareness": "awareness|session|health talk|meeting|விழிப்புணர்வு|जागरूकता|jagrukta",
}
SERVICES = {
    "iron_tablet": "iron|ifa|இரும்பு மாத்திரை|இரும்புச்சத்து|आयरन",
    "folic_acid": "folic|ஃபோலிக்|फोलिक",
    "calcium": "calcium|கால்சியம்|कैल्शियम",
    "tt_injection": "tt injection|tt|டி.டி|टीटी",
    "bcg": "bcg|பிசிஜி|बीसीजी",
    "opv": "opv|polio|போலியோ|पोलियो",
    "pentavalent": "pentavalent|पेंटावेलेंट",
    "mr_vaccine": "measles|mr vaccine|தட்டம்மை|खसरा|khasra",
    "vitamin_a": "vitamin a|வைட்டமின் ஏ|विटामिन ए",
    "ors": "ors|ஓஆர்எஸ்|ओआरएस",
    "bp_check": "bp|blood pressure|ரத்த அழுத்தம்|இரத்த அழுத்தம்|बीपी|ब्लड प्रेशर",
    "weight_check": "weight|எடை|वजन|vajan",
    "tb_medicine": "dots|tb medicine|tb tablets|காசநோய் மருந்து|டிபி மாத்திரை|टीबी की दवा",
}
PLACES = {
    "PHC": "phc|பி.எச்.சி|पीएचसी",
    "CHC": "chc",
    "SubCentre": "sub centre|subcentre|sub-centre|hsc|துணை சுகாதார நிலையம்|उप केंद्र",
    "Anganwadi": "anganwadi|அங்கன்வாடி|आंगनवाड़ी",
    "Hospital": "hospital|மருத்துவமனை|அரசு மருத்துவமனை|अस्पताल",
}
DANGERS = {
    "bleeding": "bleeding|blood loss|இரத்தப்போக்கு|ரத்தப்போக்கு|ரத்தம் வருது|ரத்தம் வருகிறது|blood varuthu|bleeding aaguthu|खून आ रहा|ब्लीडिंग|रक्तस्राव|khoon aa raha",
    "convulsions": "convulsion|fits|seizure|வலிப்பு|valippu|दौरे|दौरा|झटके|मिर्गी|daura|jhatke",
    "severe_headache": "severe headache|bad headache|கடுமையான தலைவலி|ரொம்ப தலைவலி|தலைவலி அதிகம்|romba thalaivali|तेज सिरदर्द|बहुत सिर दर्द|bahut sar dard|tez sar dard",
    "no_fetal_movement": "no fetal movement|no movement|baby not moving|baby is not moving|குழந்தை அசையவில்லை|அசைவு இல்லை|baby asaiyala|बच्चा हिल नहीं रहा|हलचल नहीं|halchal nahi",
    "newborn_fever": "fever|காய்ச்சல்|kaichal|बुखार|bukhar|bukhaar",
}
NEGATION = set(normalize("no not without denies nil இல்லை இல்ல illa illai இல்லாம नहीं नही nahi nahin nhi").split())
SPLITTERS = "then|phir|பிறகு|அப்புறம்|அப்பறம்"
NATIVE = re.compile(r"[\u0900-\u097f\u0b80-\u0bff]")


def pattern(phrase: str, native_prefix: bool = False) -> str:
    escaped = re.escape(normalize(phrase))
    if NATIVE.search(phrase):
        return BOUNDARY_LEFT + escaped if native_prefix else escaped
    return rf"(?<![^\W_]){escaped}(?![^\W_])"


def matches(text: str, groups: dict, native_prefix_keys=()):
    phrases = sorted(
        ((phrase, key) for key, group in groups.items() for phrase in group.split("|")),
        key=lambda pair: len(pair[0]),
        reverse=True,
    )
    if not phrases:
        return
    # One pass consumes a longer phrase before a nested shorter phrase.
    expressions = [
        f"(?P<p{i}>{pattern(phrase, key in native_prefix_keys)})"
        for i, (phrase, key) in enumerate(phrases)
    ]
    for found in re.finditer("|".join(expressions), text):
        phrase, key = phrases[int(found.lastgroup[1:])]
        yield found, key, phrase

# NEEDS NATIVE REVIEW
COMMANDS = {
    "stop": "stop|நிறுத்து|ruko|रुको|band|बंद",
    "repeat": "repeat|again|மறுபடி|மறுபடியும்|dobara|दोबारा|phir se|फिर से",
    "back": "back|பின்னே|peeche|पीछे",
    "cancel": "cancel|ரத்து|radd|रद्द",
}
YES = "yes|yeah|yep|ok|okay|correct|right|sure|haan|han|haa|ha|theek hai|thik hai|sahi|sahi hai|ஆமாம்|ஆமா|ஆம்|சரி|சரிதான்|ஆமாங்க|aamam|aama|sari|हाँ|हां|ठीक है|सही|सही है"
NO = "no|nope|wrong|incorrect|nahi|nahin|nhi|galat|இல்லை|இல்ல|இல்லீங்க|வேண்டாம்|தப்பு|தவறு|illa|illai|thappu|नहीं|नही|गलत"
FIELD_WORDS = {
    "beneficiary": "பெயர்|name|naam|नाम|யார்",
    "gestation_or_age_months": "மாதம்|மாசம்|month|months|mahine|mahina|महीने|महीना",
    "activity": "activity|செயல்|work|काम",
    "next_visit_date": "தேதி|date|tarikh|tareekh|तारीख|வருகை|visit|agli|अगली",
    "category": "category|வகை|type",
}
