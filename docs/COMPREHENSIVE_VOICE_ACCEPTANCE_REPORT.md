# Comprehensive voice acceptance

QA branch: `qa/comprehensive-voice-acceptance`. Baseline: `c0ca0e0`. This branch contains the campaign fixes. The original P0 branch remains at its reviewed commit.

The production-like development instance on port 18011 was read only for Docker identity and health. It was healthy as `namkural-profile-local-app-1`, with `namkural-profile-local_namkural_data` at /data. Browser writes went only to a seeded disposable SQLite database served by FastAPI on 18113 and Vite on 5192. API unit tests used per-test temporary databases and a fixed date of 2026-12-02. The acceptance stacks and provider configuration were untouched.

## Scenario ledger

PASS applies to the evidence level in each row. Browser inputs were typed Demo. They do not establish microphone or speech-recognition accuracy. Dates in the initial exploratory API run used the host calendar; automated regression dates use the explicit fixture clock.

| Scenario | Status | Exact input or action and observed result |
| --- | --- | --- |
| A1 | PASS | “Innikki Lakshmi veetukku ponen. Avanga ezhu maasam pregnant. Follow-up panninen. Adutha visit PHC-la.” Browser and API offered IDs 1 and 2, category pregnant, 7 months, follow-up, PHC, and a missing next date. |
| A2 | PASS | “Murugan wife Lakshmi veetukku innikki ponen. Avanga seven months pregnant. Follow-up completed.” API resolved ID 1 and kept 7 months and follow-up; next date remained missing. Register details were separately labelled in the browser. |
| A3 | PASS | “Priya three months pregnant. Innikki avanga veetukku ponen. Next visit PHC-la.” API returned ID 3, 3 months, pregnant and PHC, leaving activity unresolved. |
| A4 | PASS | “Priya oda newborn baby-a innikki paathen. BCG immunisation kuduthanga. Next visit Monday.” API returned newborn, immunisation, BCG, and Monday. |
| A5 | PASS | “Sunita veetukku ponen. Avanga follow-up visit pannanga. Adutha visit PHC-la next Friday.” API returned ID 8, follow-up, Friday, PHC, and missing category. |
| A6 | PASS | “Today I visited Lakshmi.” API returned an incomplete visit draft with two candidates and missing category/activity. |
| A7 | PASS | “Visited Lakshmi today. Seven months pregnant. Follow-up completed. Mild discomfort reported. Next visit tomorrow at PHC.” API kept the observation in source text, with no danger code inferred. Duration, activity, date and location were extracted. |
| B1 | PASS | “Lakshmi veetukku ponen.” API offered IDs 1 and 2. The browser A1 dropdown showed exactly those IDs, each with spouse, village and category. |
| B2 | PASS | Select Murugan / Pudur. Browser showed the register details and saved ID 1. |
| B3 | PASS | Select Selvam / Melur. Browser showed Selvam, Melur, and existing TB category separately. |
| B4 | PASS | “Visited Ranjitha today. Follow-up next Tuesday.” API kept ID null with no unrelated candidates. Browser search was not separately exercised for this input. |
| B5 | NOT VERIFIED | Full partial/alias/Tamil/no-result search matrix not exercised in Chrome. |
| B6 | PASS | Changed A1 duration from 7 to 8. Browser confirmation and stored visit both showed 8. |
| B7 | NOT VERIFIED | Set the missing A1 date to 2026-12-02 in the browser and verified persistence. Existing-date replacement was not separately exercised in Chrome. |
| B8 | PASS | Selected Selvam, then switched to Murugan before confirming. No write before approval; saved ID 1. |
| B9 | NOT VERIFIED | Edits survived beneficiary change and submission in the exercised order. Non-destructive display-toggle matrix not run. |
| C1 | PASS | “Lakshmi-ku next Tuesday PHC follow-up remind pannu.” API and browser showed Create, PHC, date and two identities. No write from preview. |
| C2 | PASS | “Lakshmi's PHC follow-up completed.” API classified Complete. Existing Care Companion tests exercised open-task completion and blocked invalid actions. |
| C3 | PASS | “Move Lakshmi's PHC follow-up to next Friday.” API classified Reschedule. Existing tests exercised a confirmed date change. |
| C4 | PASS | “Cancel Lakshmi's PHC follow-up.” API classified Cancel. Existing tests covered confirmed cancellation and retained action history. |
| C5 | PASS | “Lakshmi-ku follow-up panninen.” API returned a visit draft, without a Complete action. |
| C6 | PASS | “Lakshmi follow-up update pannunga.” Initially produced a visit draft. The fix returns an unambiguous clarification warning, with neither a visit nor a care action or write. |
| C7 | NOT VERIFIED | “Create a reminder for Lakshmi.” API returned Create, unresolved identity, and no due date. Full clarification was not exercised here. Location is optional under the current reminder contract. |
| D1 | PASS | “Lakshmi wife of Murugan. Seven months pregnant. Severe headache irukku. Next PHC visit tomorrow.” API returned one reported severe headache and a PHC date. |
| D2 | PASS | “Lakshmi seven months pregnant. No bleeding. Next visit tomorrow.” No positive bleeding code; negation stayed in source text. |
| D3 | PASS | “Lakshmi seven months pregnant. Severe headache and bleeding reported. Next visit PHC tomorrow.” Both existing danger codes retained. |
| D4 | PASS | “Innikki Lakshmi veetukku ponen. Avanga ezhu maasam pregnant. Follow-up completed. Next PHC visit tomorrow. Next Tuesday-ku separate reminder set pannunga.” API returned a visit and a separate Create preview. Fixed-clock regression verified distinct tomorrow/Tuesday dates. |
| D5 | PASS | “Visited Lakshmi today. Seven months pregnant. Severe headache reported. Next Tuesday PHC follow-up.” API kept one visit, headache, next date and PHC, with no inferred separate task. |
| D6 | PASS | “Lakshmi is seven months pregnant. Actually eight months pregnant.” Previously retained 7 with a warning. Now leaves duration null and puts it in field conflicts and missing fields for explicit review. |
| D7 | PASS | “Ranjitha has severe headache. Visit tomorrow at PHC.” API kept unresolved identity, headache, next date and PHC. |
| E1 | PASS | “இன்று லட்சுமி வீட்டிற்குச் சென்றேன். அவர் ஏழு மாத கர்ப்பிணி. அடுத்த சந்திப்பு PHC-ல்.” Fixed missing duration; API now returns pregnant, 7 and PHC. |
| E2 | PASS | “Innikki Lakshmi veetukku ponen. Avanga ezhu maasam pregnant. Next visit PHC-la.” API returned 7 and PHC, with unresolved identity/activity. |
| E3 | PASS | “Aaj Priya ke newborn ko BCG lagwaya. Agli visit Monday ko PHC mein hai.” API returned newborn, BCG, Monday and PHC. |
| E4 | PASS | “Visited Sunita today. She is three months pregnant. Follow-up completed. Next visit Tuesday at PHC.” API returned ID 8, 3 months, follow-up, Tuesday, PHC. |
| E5 | PASS | “Priya oda baby-ku BCG vaccination next Monday. Reminder create pannunga.” Previously returned unknown. Now returns only Create for Priya and Monday. |
| E6 | NOT VERIFIED | Draft-preserving language switch sequence not run. |
| F1 | NOT VERIFIED | Fresh live STT not run. P0 live synthetic Tamil STT had HTTP 200 and nonempty transcript, and existing container health still reported that success. |
| F2 | NOT VERIFIED | Fresh live TTS not run. P0 live Tamil TTS had HTTP 200 and a decodable WAV. Existing health still reported that success. |
| F3 | PASS | Mock short STT timeout then successful retry. |
| F4 | PASS | Mock TTS upstream failure and later recovery, without restart. |
| F5 | PASS | Mock HTTP 401 and 403 returned authentication and did not retry. |
| F6 | PASS | Mock HTTP 429 retained Retry-After and did not retry. |
| F7 | PASS | Malformed complete audio rejected before contacting upstream. |
| F8 | PASS | Mock failures affected only their corresponding mode. |
| F9 | PASS | Mock subsequent requests recovered on the same app instance. |

**Totals:** 38 PASS, 0 FAIL, 0 BLOCKED, 7 NOT VERIFIED.

## Defects and regression

- Tamil duration: the unit lexicon lacked the attributive form `மாத`. Added it alongside the existing form `மாதம்`.
- Conflicting durations: explicit-identity extraction chose the first mention while issuing only a warning. Both duration mentions now leave the value unresolved and block confirmation until corrected.
- Standalone reminder: linked-reminder deduplication compared a care request with the provisional visit draft extracted from that same request. Restricted deduplication to a separate care clause following a visit.
- Ambiguous update: a bare follow-up update fell through to visit intake. Added a clarification message without manufacturing an actionable draft.

New regressions are in `backend/tests/test_comprehensive_voice_acceptance.py`. Full results: **391 backend, 110 frontend**, TypeScript and production build passed. Existing confirmation, idempotency, care and profile tests passed. No fresh provider requests, microphone test, human listening, full keyboard audit or screen-reader test was performed.

The isolated browser visit changed visits 14 → 15 and follow-ups 14 → 15. Before confirmation, visits remained at 14. SQLite quick_check returned ok, and visit 15 had exactly one linked follow-up. Beneficiaries stayed at 8; referrals, stock items, stock movements and care events stayed at zero. Existing regression tests exercised replay and one-use tokens. No credentials were loaded by the isolated server. No new credential logging was introduced; a fresh production log and bundle secret audit was not performed.

Screenshots are in the sibling `NamKural-campaign-review` directory: duplicate selector, edited confirmation, Saved, and reminder creation.
