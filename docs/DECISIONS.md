# Phase 1 decisions

- The repository lives in a dedicated NamKural directory. The frontend status counts beneficiaries from their list endpoint and displays cloud configuration when both key flags are true.
- No keywords were added to `lexicon.py`. Tamil and Hindi category, activity, services, place, danger sign, negation and segmentation lists, including transliterations, **NEEDS NATIVE REVIEW**. Tamil and Hindi number and unit lists, date phrases, weekday lists, and seed aliases also **NEEDS NATIVE REVIEW**.
- Multiword names, husband aliases, and villages use contiguous token matches. Tamil and Devanagari prefix matches count as exact lexical matches. Candidate sets in an unsplit clause can share evidence. Leading text in a split transcript attaches to the first named segment, and an unmentioned span after a named segment attaches to the preceding candidate set. Noncontiguous source slices are separated by a single space.
- Danger sign negation checks the two neighboring tokens on each side of a single-keyword match within the same punctuation-delimited clause. Repeated evidence yields unique enum values. Month warnings are evaluated per draft and emitted once per transcript.
- A new visit inherits the category supplied with a newly created beneficiary when the visit omits its category. Invalid request formats use `invalid_format` and nested errors use dotted field names. Write transactions reserve SQLite's writer lock before checking for a duplicate idempotency key.
- Seed rows use 10:00 IST for `created_at`, unknown places and month values are null on past visits, and unmatched husband alias arrays are empty. Follow-ups with the same due date are sorted by ID.
- With clock overrides enabled, a supplied naive timestamp is interpreted in IST. A supplied `now` without `today` determines the day, and a supplied `today` without `now` sets the date of the request clock. When both are present each controls its corresponding date or timestamp.
- The runtime uses application request logging and disables Uvicorn access logging to omit query strings. API documentation endpoints are disabled. The clean clone uses a separate Compose project so its cleanup targets its own volume, and requires port 8000 to be free.

# Phase 2 decisions

- `திரும்ப` is deliberately excluded from commands because it can mean “again” in colloquial Tamil. All new dialogue word lists and localized copy are marked NEEDS NATIVE REVIEW. Confirmation examples use the stored display alias for the active language.
- A name and matching auxiliary evidence for a duplicate name intersect when both are present. Conflicting evidence stays ambiguous. A merged turn keeps the original draft source text and visit date. A bare month number is accepted only for the month question and never copied from the beneficiary record.
- Desktop Chrome is the speech target. Edge and other browsers may expose the same APIs. Browser speech recognition can use a browser-managed network service and TTS voice availability varies by device. The Demo drawer is the keyless fallback. No spoken barge-in is implemented. Tapping the mic interrupts playback.
- The controller inserts a short gap after synthesis and lets the start beep finish before opening recognition. It keeps transient audio state outside the reducer and drops stale interpretation responses when a prompt is replaced. Voice permission and availability errors open Demo and expose choices for the current question.
- A pending confirmation interpretation retains the confirming phase so the save effect has a single explicit phase gate. Correcting a beneficiary clears a DB-derived category. Creating and retrying a save use the same per-draft key until completion. When both apply, the remaining draft's danger line follows the previous draft's saved line.
- The local hook for browser UI state uses React's external-store subscription. No additional source helper files were needed. Demo and navigation labels specified in English are shared across languages. The document title stays in the built HTML for the Phase 1 smoke check.
- The confirmation fixture heading D40–D48 lists twelve utterances. Suffixes on D48 preserve all twelve. Repeated D60, D70 and D80 cases receive numeric suffixes.

# Phase 2.1 decisions

- E1 and the reducer read-back use “7 மாத கர்ப்பிணி” and “செவ்வாய்க்கிழமை, டிசம்பர் 8”. E4 uses “திங்கட்கிழமை, டிசம்பர் 7”. E2, E3 and the English Priya example keep their wording.
- E5–E7 add the prior visit date immediately after the name and use the localized sub-centre label. Same-day confirmations omit this clause. The Tamil display-name/date check now expects the full weekday, followed by the month and day.
- Place formatting always uses the locale map. PHC and CHC intentionally share their enum spelling in all languages, as does English Anganwadi. Reminder tests verify the specified Tamil, Hindi and English time strings.
- The copy sheet is a one-time review snapshot. The locale definitions and formatter remain the editable sources.
