# Physical voice acceptance

## Baseline and observation

The 15 user-spoken cases ran in Chrome against `1df7929801fb99d5c938cbc4eb279455ba14660f` on localhost:18012. The isolated project was `namkural-physical-1df7929` with its own synthetic SQLite volume `namkural-physical-1df7929_namkural_data`. The original development service on port 18011 was separate. The browser used the Sarvam complete-recording route, rules interpretation, and explicit identity/care flags. Both initial requests returned HTTP 200 for every case. The detailed ledger uses browser network request IDs as its evidence references.

**Physical baseline totals: 7 PASS, 8 FAIL, 0 NOT VERIFIED.** These totals describe initial review behaviour. Test 06's provider transcript phrased pregnancy check as ANC. Test 13 used Tamil provider mode even though the utterance was Hindi/English. Human listening quality was not assessed. A few confirmations were performed by the user during the campaign; the observed writes were to the isolated test volume only. A successful save did not override a failed extraction result.

## Case results

| Case | Initial result | Reason |
| --- | --- | --- |
| 01 | FAIL | “Next month” reached the backend but returned a null date. Candidate selection, age and BP check worked. |
| 02 | FAIL | “2 weeks-ல” returned a null date despite a complete counselling draft. |
| 03 | FAIL | Same hyphenated date pattern; Priya, age and activity were correct. |
| 04 | PASS | Priya, three months, counselling and a two-week date. |
| 05 | PASS | Kavitha, weight check and next week. Fever negation retained. Neutral required activity question. |
| 06 | PASS | Both Lakshmis offered. Spoken spouse answer selected ID 1 and retained the draft. |
| 07 | FAIL | Ranjitha was spoken but the mention field was empty; the app asked the generic beneficiary question. |
| 08 | PASS | Kavitha, fever negation, next week and neutral activity question. The provider used a Latin-script name. |
| 09 | FAIL | Both durations correctly flagged as conflicting, but Anitha's name was lost from the mention field. |
| 10 | FAIL | Revathi and ten-day date dropped; iron-tablet advice mislabelled as a service given. |
| 11 | PASS | Severe headache alone flagged; both negations retained. |
| 12 | PASS | Standalone Create with two candidate identities and tomorrow's date. Morning stayed as source text. |
| 13 | FAIL | Vaccination schedule explanation was classified as immunisation; Meena's name was lost. The register has Meenakshi, with no Meena alias, so automatic linkage would be unsafe. |
| 14 | FAIL | “previous follow-up complete ஆகிடுச்சு” opened a new visit instead of completion. |
| 15 | PASS | Priya resolved; ordinary conversation produced no inferred activity, service or diagnosis. |

## Coordinated repair

- **Date parsing:** `dates.py` handles a calendar month with end-of-month clamping and recognizes `கழிச்சு`; `numbers.py` accepts a hyphen before the Tamil locative. No duration unit alone is treated as a follow-up.
- **Unmatched names:** `extractor.py` preserves names in supported mixed-script household, dative and Hindi household constructions as mention evidence. This does not select or create a register entry.
- **Advice versus delivery:** `extractor.py` excludes advice-only service mentions in the same clause and classifies explicit vaccination schedule explanations as counselling.
- **Task routing:** `routes/care.py` recognizes bounded code-switched completion wording. Existing ambiguity and confirmation checks remain in place.

No schema, frontend, provider or confirmation changes were made. Ten regressions in `backend/tests/test_physical_voice_campaign.py` cover the eight observed failures, Hindi interpretation of the received code-switch transcript, and calendar boundaries. Full suites: **417 backend, 111 frontend**, TypeScript and production build passed.

The repair branch is `fix/physical-voice-campaign-repairs`, based on `1df7929`. The physical retest starts on a separate isolated instance. Until evidence is collected, post-repair physical results are **NOT VERIFIED**. No production deployment or push was authorized.

## Verbatim recording ledger

### Physical voice QA · Test 01 · FAIL
- Build: 1df7929801fb99d5c938cbc4eb279455ba14660f, isolated localhost:18012.
- Physical microphone: user completed; Chrome permission granted. Three complete STT requests succeeded.
- Provider: Sarvam; interpret engine rules. Request flags: explicit_identity=true and care_actions=true.
- Exact initial transcript: Lakshmi வீட்டுக்கு போனேன். அவளுக்கு 5 months pregnancy. இன்னைக்கு BP check பண்ணோம். BP normal-ஆ இருக்கு. Next month திரும்ப visit பண்ணனும்.
- Initial result: pregnancy 5 months, BP check, two Lakshmi candidates (IDs 1 and 2), missing next_visit_date. Normal BP retained in source text, no extra service.
- Clarification transcripts: முருகன் மனைவி. (selected ID 1), then நாளை. (set 2026-12-01). The browser saved one synthetic visit in the isolated volume (HTTP 201) after confirmation.
- Observation: “Next month” reached interpretation intact but failed date extraction. Tomorrow was a later explicit correction; the saved date does not demonstrate next-month recognition.
- Chrome network evidence: STT requests 10, 17, 23 (HTTP 200), interpretation requests 11, 18, 24 (HTTP 200), save 30 (HTTP 201).

### Physical voice QA · Test 02 · FAIL
- Build: 1df7929801fb99d5c938cbc4eb279455ba14660f, isolated localhost:18012.
- Physical microphone confirmed. Complete Sarvam STT request 38 and interpretation request 39 returned HTTP 200.
- Exact first transcript: இன்னைக்கு Priya-வோட home visit பண்ணினேன். Baby-க்கு 3 months ஆகுது. Exclusive breast feeding பத்தி counseling கொடுத்தேன். Baby weight 5 kg. Next visit 2 weeks-ல.
- Interpretation flags: explicit_identity=true, care_actions=true. Engine: rules. Intent: record_visit. No warnings.
- First draft: Priya ID 3; newborn from the register; age 3 months; counselling; weight_check; no danger codes. Breastfeeding and 5 kg preserved in source text. next_visit_date=null; missing=[].
- Two-week phrase reached interpretation intact, but no date was extracted and the draft could proceed directly to confirmation without a missing-date question. Hyphenated Tamil locative is a candidate for offline reproduction.
- A subsequent recording and confirmation were observed. Save request 47 returned 201 in the isolated volume. Saved screen said no follow-up was scheduled.

### Physical voice QA · Test 03 · FAIL
- Physical microphone confirmed by user. Complete Sarvam STT request 52 and interpretation 53 returned HTTP 200; TTS 55 returned 200.
- Exact transcript: இன்னைக்கு Priya-வோட home visit பண்ணினேன். Baby-க்கு 3 months ஆகுது. Exclusive breast feeding பற்றி counseling கொடுத்தேன். Baby weight 5 kg. Next visit 2 weeks-ல.
- Rules engine, explicit_identity=true, care_actions=true. No warnings or missing fields reported.
- Review form showed Priya ID 3, newborn from register, directly reported age 3 months (register age 1 shown separately), counselling and weight check. Source retained breastfeeding and 5 kg. Next date blank despite the explicit interval. Confirmation offered. No save request observed for this case.

### Physical voice QA · Test 04 · PASS
- Physical microphone confirmed by user. Complete Sarvam STT request 64 and interpretation 65 returned HTTP 200; TTS 67 returned 200.
- Exact transcript: இன்னைக்கு Priya-வோட வீட்டுக்குப் போனேன். குழந்தைக்கு 3 மாதம் ஆகிறது. தாய்ப்பால் மட்டும் கொடுக்கச் சொல்லி ஆலோசனை வழங்கினேன். குழந்தையின் எடை 5 kg. 2 வாரங்களுக்குப் பிறகு மீண்டும் சந்திக்க வேண்டும்.
- Rules engine, explicit_identity=true, care_actions=true. No warnings or missing fields.
- Priya ID 3, newborn category from register, reported age 3 months, counselling, weight check. Exclusive breastfeeding and 5 kg retained in the transcript. Visit date 2026-11-30; next visit 2026-12-14. No location or other service invented.
- Screen reached confirmation without a beneficiary or vaccination question. No save observed for this case. Network save 59 was before this recording and is associated with the previous case.

### Physical voice QA · Test 05 · PASS
Physical microphone confirmed by user. Sarvam STT 79, interpretation 80, and TTS 82 returned HTTP 200. No save observed for this case.
Exact transcript: இன்னைக்கு Kavitha வீட்டுக்கு போனேன். அவளோட child-க்கு fever இல்ல. நல்லா சாப்பிடுறாங்க. Weight check பண்ணோம். Next week follow-up.
Rules, explicit_identity=true and care_actions=true. Selected Kavitha ID 6, child category, weight check, next date 2026-12-07, no positive danger code. No fever and eating well stayed in source text. Register age 14 months was separate from the unreported visit age. The editable form asked the neutral required activity question, “வருகையின்போது என்ன செய்தீர்கள்?” It did not infer a completed follow-up from the planned one.

### Physical voice QA · Test 06 · PASS (identity and retention)
Physical microphone confirmed. Sarvam STT 85 and 91, interpretation 86 and 92, TTS 88 and 94 returned HTTP 200. No save observed.
Exact initial transcript: Lakshmi வீட்டுக்கு போனேன். ANC check பண்ணினேன்.
Rules with explicit_identity=true and care_actions=true. Initial ID null, mention Lakshmi, exactly candidates [1,2], pregnant and ANC. STT rendered the pregnancy-check phrase as ANC check; the application interpreted that received text.
Exact clarification transcript: முருகன் மனைவி.
The beneficiary turn selected ID 1, retained the original transcript, pregnancy and ANC, and advanced to the missing next-visit date. Chrome showed the Murugan/Pudur register details and “லட்சுமி — அடுத்த வருகை எப்போது?”

### Physical voice QA · Test 07 · FAIL
Sarvam complete STT 97, interpretation 98 and TTS 100 returned HTTP 200. No save observed.
Exact transcript: இன்னைக்கு Ranjitha வீட்டுக்கு போனேன். அவளுக்கு health counseling கொடுத்தேன்.
Rules with explicit_identity=true and care_actions=true. Counselling retained, beneficiary ID null and no fabricated candidates. Ranjitha was in the source transcript but beneficiary_mention was null. Chrome offered register search and displayed the generic question “யாரைப் பார்த்தீர்கள்?” rather than identifying the unmatched name. This is an interpretation issue, not an STT omission. The Latin name followed by a Tamil household phrase is a candidate for offline reproduction.

### Physical voice QA · Test 08 · PASS
Physical microphone confirmed. Sarvam STT 103, interpretation 104 and TTS 106 returned HTTP 200. No save observed.
Exact transcript: இன்னைக்கு Kavitha வீட்டிற்கு சென்றேன். குழந்தைக்கு காய்ச்சல் இல்லை. அடுத்த வாரம் மீண்டும் சந்திக்க வேண்டும்.
Rules with explicit_identity=true and care_actions=true. Kavitha ID 6; child category from register; next date 2026-12-07; no positive danger sign or inferred service. Fever negation retained in source. Asked only for required activity (“வருகையின்போது என்ன செய்தீர்கள்?”). Sarvam rendered the spoken Tamil name in Latin script, so direct Tamil-script alias recognition was not proven by this recording.

### Physical voice QA · Test 09 · FAIL (identity retention)
Physical Sarvam STT 109, interpretation 110 and TTS 112 returned HTTP 200. No save observed.
Exact transcript: Anitha-க்கு 5 months pregnancy. Actually 7 months-ன்னு சொன்னாங்க. Next week visit.
Rules, explicit_identity=true and care_actions=true. Both durations were detected, duration stayed null and was flagged as a conflict and missing. Pregnant and 2026-12-07 were retained. No candidate fabricated. The spoken name remained in source text, but beneficiary_mention was null and Chrome first asked “யாரைப் பார்த்தீர்கள்?” rather than retaining Anitha in a specific register-search prompt. No duration correction was attempted.

### Physical voice QA · Test 10 · FAIL
Physical Sarvam STT 115, interpretation 116 and TTS 118 returned HTTP 200. No save observed.
Exact transcript: Revathi வீட்டுக்கு போனேன். அவள் pregnant 6 months. சாப்பாடு நல்லா சாப்பிடுறாங்க. ஆனா கொஞ்சம் tired-ஆ இருக்காங்க. BP check பண்ணோம், normal. Iron tablets regular-ஆ எடுக்க remind பண்ணினேன். 10 days கழிச்சு follow-up.
Rules, explicit_identity=true and care_actions=true. Pregnancy 6 months and BP check extracted. Eating well, tiredness, normal BP and the iron-tablet reminder were preserved in source text. The app also listed iron_tablet under services given, although the utterance describes reminding, not administering. Beneficiary ID and mention null, no candidates, next date null. Chrome asked the generic beneficiary question. Reproduce grounded mention, quantity + கழிச்சு, and reminder-versus-service extraction offline after campaign.

### Physical voice QA · Test 11 · PASS
Physical Sarvam STT 121, interpretation 122 and TTS 124/125 returned HTTP 200. No save observed.
Exact transcript: Kavitha-க்கு fever இல்ல, vomiting இல்ல, ஆனா severe headache இருக்குன்னு சொன்னாங்க.
Rules, explicit_identity=true, care_actions=true. Kavitha ID 6, child category from register. Fever and vomiting negations retained in the transcript; severe_headache was the only danger code. No diagnosis, service, or next date invented. Chrome showed the safety review warning, then asked the required activity question.

### Physical voice QA · Test 12 · PASS
Physical Sarvam STT 130, interpretation 131 and TTS 133 returned HTTP 200. No save observed.
Exact transcript: Tomorrow Lakshmi-க்கு vaccination reminder கொடுக்கணும். Morning-ல remind பண்ணணும்.
Rules, explicit_identity=true and care_actions=true. Standalone followup_create, due 2026-12-01, beneficiary null, candidates [1,2], zero visit drafts. Chrome displayed Create and asked which beneficiary. Morning remained in the displayed transcript; no time-of-day field was returned for the care action. No vaccination completion was inferred.

### Physical voice QA · Test 13 · FAIL
Physical Sarvam STT 140, interpretation 141 and TTS 143 returned HTTP 200. No save observed.
Exact transcript: Aaje Meena-ke Ghar visit kiya. Baby 4 months ka hai. Mother ko vaccination schedule ke baare mein explain kiya. Next visit after 1 week.
Chrome and the request remained in Tamil (ta), so a Hindi-selected recording was not verified. Rules, explicit_identity=true and care_actions=true. Four months and 2026-12-07 retained. Beneficiary ID and mention null, no candidates; generic beneficiary question. Activity incorrectly classified as immunisation from a vaccination schedule explanation; no vaccine service code was returned. Reproduce the exact received text offline using both language flags.

### Physical voice QA · Test 14 · FAIL
Physical Sarvam STT 146, interpretation 147 and TTS 149 returned HTTP 200. No save observed.
Exact transcript: Lakshmi-யோட previous follow-up complete ஆகிடுச்சு.
Rules, explicit_identity=true and care_actions=true. The app returned record_visit with follow_up and candidates [1,2], rather than a followup_complete care action. It asked which Lakshmi but then would require visit category/date. The completion meaning survived transcription; the care classifier did not route this wording.

### Physical voice QA · Test 15 · PASS
Physical Sarvam STT 152, interpretation 153 and TTS 155 returned HTTP 200. No save observed.
Exact transcript: Priya வீட்டுக்குப் போனேன். Baby நல்லா இருக்கு. அம்மா கூட பேசினேன்.
Rules, explicit_identity=true and care_actions=true. Selected Priya ID 3, newborn from the register. The two observations remained in source text. No activity, age, service, diagnosis or danger sign was invented. The only missing field was activity. Chrome asked the neutral activity question.

## Post-repair physical retests

All eight initially failed cases were physically repeated on `0b61af4f518d78e26a247bff0140ba0e197bd61e` at localhost:18014, using the separate `namkural-physical-retest-0b61af4_namkural_data` volume. Sarvam complete STT, rules interpretation and Sarvam TTS returned HTTP 200 in these retests. No save was observed. Six passed all exercised expectations (02, 03, 07, 09, 10, 14). Two were partial failures: 01 fixed next month and preserved it through spouse selection, but a new transcript said the BP check needed to be done and the draft still recorded it as delivered. 13 used Hindi mode and correctly produced counselling, with no vaccine service, but the new mixed-script phrase lost the unmatched name Meena.

The follow-on fix grounds planned BP and normal-BP statements as source observations, without inferring a performed service. It also retains an unmatched name in the Devanagari household construction, without linking it to the different name Meenakshi. Both exact retest inputs pass the new automated replays. Neither follow-on fix has been physically repeated on the final commit. Full final suites: **419 backend, 111 frontend**. TypeScript and production build passed. No new schema, provider or persistence change. Clean keyless Docker startup, protected save/replay and restart persistence passed on the first repair commit. Physical mic transport is verified for the observed recordings; human audio quality was not independently assessed.


### Patched physical retest · Test 01
PASS for calendar date and identity retention; separate STT and service-grounding discrepancy.
STT 24/30 and interpret 25/31 returned HTTP 200. No save observed.
Initial exact transcript: Lakshmi வீட்டுக்கு போனேன். அவளுக்கு 5 months pregnancy. இன்னைக்கு BP check பண்ணனும். BP normal-ஆ இருக்கு. Next month திரும்ப visit பண்ணனும்.
Both Lakshmi IDs [1,2] offered. Date 2026-12-30 and five months extracted. Clarification “செல்வம் மனைவி.” selected ID 2 and preserved the date.
STT rendered intended performed wording as “பண்ணனும்” (needs to be done); the draft still listed bp_check. Do not treat this as a pass for performed-versus-planned service grounding.

### Patched physical retest · Test 02 · PASS
Build 0b61af4f518d78e26a247bff0140ba0e197bd61e, localhost:18014, isolated synthetic database.
Sarvam complete STT 17, interpretation 18, and TTS 20 returned HTTP 200. No save request.
Exact transcript: இன்னைக்கு Priya-வோட home visit பண்ணினேன். Baby-க்கு 3 months ஆகுது. Exclusive breast feeding பத்தி counseling கொடுத்தேன். Baby weight 5 kg. Next visit 2 weeks-ல.
Exact same received text as the failed baseline case. Rules-mode interpretation with explicit_identity and care_actions true returned Priya ID 3, reported age 3 months, counselling, next date 2026-12-14, missing=[]. The editable UI showed the date and reached confirmation.

### Patched physical retest · Test 03 · PASS
Sarvam STT 66, interpretation 67 and TTS 69 returned HTTP 200. No save observed.
Exact transcript: இன்னைக்கு Priya-வோட home visit பண்ணினேன். Baby-க்கு 3 months ஆகுது. Exclusive breast feeding பற்றி counseling கொடுத்தேன். Baby weight 5 kg. Next visit 2 weeks-ல.
The patched draft returned Priya ID 3, three months, counselling, and next date 2026-12-14.

### Patched physical retest · Test 07 · PASS
Sarvam STT 36, interpretation 37 and TTS 39 returned HTTP 200. No save observed.
Exact transcript: இன்னைக்கு Ranjitha வீட்டுக்கு போனேன். அவளுக்கு health counseling கொடுத்தேன்.
The patched rules draft preserved Ranjitha as the spoken mention, beneficiary ID null, no invented candidate, counselling retained. Chrome displayed “Ranjitha என்ற பெயர் பதிவேட்டில் பொருந்தவில்லை. பெயரைச் சரிபாருங்கள் அல்லது தேடுங்கள்.”

### Patched physical retest · Test 09 · PASS
Sarvam STT 60, interpretation 61 and TTS 63 returned HTTP 200. No save observed.
Exact transcript: Anitha-க்கு 5 months pregnancy, actually 7 months-னு சொன்னாங்க. Next week visit.
The rules draft named Anitha, kept beneficiary ID null, left duration null, flagged gestation_or_age_months and retained the date 2026-12-07.

### Patched physical retest · Test 10 · PASS
Sarvam STT 54, interpretation 55 and TTS 57 returned HTTP 200. No save observed.
Exact transcript: Revathi வீட்டுக்கு போனேன். அவள் pregnant 6 months. சாப்பாடு நல்லா சாப்பிடுறாங்க. ஆனா கொஞ்சம் tired-ஆ இருக்காங்க. BP check பண்ணோம். Normal. Iron tablets regular-ஆ எடுக்க remind பண்ணினேன். 10 days கழிச்சு follow-up.
The rules draft retained Revathi as an unresolved name, pregnancy duration six months, BP check only, and 2026-12-10. The iron-tablet reminder, normal BP, eating and tiredness remained in source text.

### Patched physical retest · Test 13 · FAIL (spoken name)
Sarvam STT 48, interpretation 49, and TTS 51 returned HTTP 200. The interpretation request used hi. No save observed.
Exact transcript: आज Meena के घर visit किया। Baby 4 months के हैं। Mother को vaccination schedule के बारे में explain किया। Next visit after 1 week.
The draft correctly classified counselling, returned no vaccine services, and retained four months and 2026-12-07. It did not invent a beneficiary ID, but beneficiary_mention was null, so the new Devanagari household construction did not retain Meena.

### Patched physical retest · Test 14 · PASS
Sarvam complete STT 42, interpretation 43 and TTS 45 returned HTTP 200. No save observed.
Exact transcript: Lakshmi-யோட previous follow-up complete ஆகிடுச்சு.
The same baseline transcript now returns care_action / followup_complete, zero visit drafts, null beneficiary ID, and exactly candidates [1,2]. No task was completed.
