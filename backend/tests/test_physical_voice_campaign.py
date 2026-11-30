from datetime import date

import pytest

from app.dates import find_dates
from test_voice_interpretation_regression import interpret


@pytest.mark.parametrize(("transcript", "due"), [
    ("Lakshmi வீட்டுக்கு போனேன். அவளுக்கு 5 months pregnancy. இன்னைக்கு BP check பண்ணோம். BP normal-ஆ இருக்கு. Next month திரும்ப visit பண்ணனும்.", "2027-01-02"),
    ("இன்னைக்கு Priya-வோட home visit பண்ணினேன். Baby-க்கு 3 months ஆகுது. Exclusive breast feeding பத்தி counseling கொடுத்தேன். Baby weight 5 kg. Next visit 2 weeks-ல.", "2026-12-16"),
    ("இன்னைக்கு Priya-வோட home visit பண்ணினேன். Baby-க்கு 3 months ஆகுது. Exclusive breast feeding பற்றி counseling கொடுத்தேன். Baby weight 5 kg. Next visit 2 weeks-ல.", "2026-12-16"),
])
def test_physical_spoken_relative_dates(client, transcript, due):
    draft, = interpret(client, transcript)["drafts"]
    assert draft["next_visit_date"] == due
    assert draft["source_text"] == transcript
    if "Priya" in transcript:
        assert (draft["beneficiary_id"], draft["gestation_or_age_months"], draft["activity"]) == (3, 3, "counselling")
    else:
        assert [p["id"] for p in draft["ambiguous"]["beneficiary"]] == [1, 2]
        assert draft["services_given"] == ["bp_check"]


@pytest.mark.parametrize(("name", "text"), [
    ("Ranjitha", "இன்னைக்கு Ranjitha வீட்டுக்கு போனேன். அவளுக்கு health counseling கொடுத்தேன்."),
    ("Anitha", "Anitha-க்கு 5 months pregnancy. Actually 7 months-ன்னு சொன்னாங்க. Next week visit."),
])
def test_physical_unknown_names_retained_without_selection(client, name, text):
    draft, = interpret(client, text)["drafts"]
    assert draft["beneficiary_mention"] == name
    assert draft["beneficiary_id"] is None and not draft["ambiguous"]
    if name == "Anitha":
        assert draft["gestation_or_age_months"] is None
        assert draft["field_conflicts"] == ["gestation_or_age_months"]


def test_physical_advice_is_not_an_administered_service(client):
    text = "Revathi வீட்டுக்கு போனேன். அவள் pregnant 6 months. சாப்பாடு நல்லா சாப்பிடுறாங்க. ஆனா கொஞ்சம் tired-ஆ இருக்காங்க. BP check பண்ணோம், normal. Iron tablets regular-ஆ எடுக்க remind பண்ணினேன். 10 days கழிச்சு follow-up."
    draft, = interpret(client, text)["drafts"]
    assert draft["beneficiary_mention"] == "Revathi" and draft["beneficiary_id"] is None
    assert draft["gestation_or_age_months"] == 6
    assert draft["services_given"] == ["bp_check"]
    assert draft["next_visit_date"] == "2026-12-12"
    assert draft["source_text"] == text


@pytest.mark.parametrize("lang", ["ta", "hi"])
def test_physical_schedule_explanation_is_counselling(client, lang):
    text = "Aaje Meena-ke Ghar visit kiya. Baby 4 months ka hai. Mother ko vaccination schedule ke baare mein explain kiya. Next visit after 1 week."
    draft, = interpret(client, text, lang)["drafts"]
    assert draft["beneficiary_mention"] == "Meena" and draft["beneficiary_id"] is None
    assert (draft["gestation_or_age_months"], draft["next_visit_date"]) == (4, "2026-12-09")
    assert draft["activity"] == "counselling" and draft["services_given"] == []


def test_physical_previous_followup_is_completion_not_visit(client):
    result = interpret(client, "Lakshmi-யோட previous follow-up complete ஆகிடுச்சு.")
    assert result["intent"] == "care_action" and not result["drafts"]
    action = result["care"]
    assert action["action"]["kind"] == "followup_complete"
    assert action["field"] == "beneficiary" and [p["id"] for p in action["choices"]] == [1, 2]


def test_next_calendar_month_clamps_short_month_and_rolls_year():
    assert find_dates("Next month", date(2026, 1, 31))[1] == date(2026, 2, 28)
    assert find_dates("அடுத்த மாதம்", date(2026, 12, 31))[1] == date(2027, 1, 31)


def test_physical_retest_devanagari_household_retains_unmatched_meena(client):
    text = "आज Meena के घर visit किया। Baby 4 months के हैं। Mother को vaccination schedule के बारे में explain किया। Next visit after 1 week."
    draft, = interpret(client, text, "hi")["drafts"]
    assert draft["beneficiary_mention"] == "Meena" and draft["beneficiary_id"] is None
    assert draft["activity"] == "counselling" and not draft["services_given"]
    assert draft["gestation_or_age_months"] == 4 and draft["next_visit_date"] == "2026-12-09"


def test_physical_retest_planned_bp_is_not_a_delivered_service(client):
    text = "Lakshmi வீட்டுக்கு போனேன். அவளுக்கு 5 months pregnancy. இன்னைக்கு BP check பண்ணனும். BP normal-ஆ இருக்கு. Next month திரும்ப visit பண்ணனும்."
    draft, = interpret(client, text)["drafts"]
    assert draft["services_given"] == []
    assert draft["activity"] is None and draft["next_visit_date"] == "2027-01-02"
    assert draft["source_text"] == text
