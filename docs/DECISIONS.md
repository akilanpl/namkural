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

# Phase 3 decisions

- Bulbul defaults to `bulbul:v3` with `ritu` and pace `0.95`. To use `bulbul:v4-flash`, set `SARVAM_TTS_MODEL` and choose a `SARVAM_TTS_SPEAKER` in the form `<name>_<language>_<style>`. The adapter omits the field when that model's speaker reaches the server as an empty string. Compose applies its default to unset and empty variables, so use a persona ID with Compose or pass an explicit empty value directly to the server. [Sarvam speaker reference](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/how-to/change-the-speaker-voice)
- STT bounds multipart parsing in memory and preserves the original filename and MIME type. It never caches uploads or recognition output. The requested TTS cache stores only synthesized WAVs and evicts by oldest write time. The separate live smoke uses a temporary file for the synthetic greeting, as specified.
- The token bucket and daily cap are process-local and reset on restart. The daily count also resets on the IST date boundary. Each attempted upstream request, including retries, consumes one unit. TTS cache hits consume none. Forwarded IPs should be set by the serving proxy if one is used.
- Groq runs after rules. One retry in the same deadline handles schema errors or a transient failure. Exact normalized evidence and canonical values are required. Dates go through the rules date parser. An additional proposal alongside existing rule drafts needs a grounded, distinct beneficiary. The merge retains existing rule values, unions service and danger lists, and assigns 0.6 to newly filled fields.
- The voice preference defaults to Cloud when configured. Keyless settings select Built-in, and a Sarvam-only header reports Sarvam without implying Groq is configured. The controller retries the current listening turn via browser STT after a cloud error, without touching dialogue failure counters. Two consecutive provider failures disable cloud voice until reload. TTS prefetches the following line and can fall back one line at a time. The conversation shows the engine used for the initial extraction because clarification always runs rules.
- The RMS detector samples every 50 ms and uses the specified 150 ms start, 400 ms minimum speech, 1,500 ms trailing silence, 6,000 ms no-speech timeout, and 25,000 ms ceiling. The browser may select a recording MIME type when WebM/Opus is unavailable.
- Benchmark clips are supplied separately and resolved relative to the manifest. A benchmark needs Sarvam and can run with rules-only extraction. It reports timed-out or failed requests as failed clips. Live smoke requires both provider keys and skips cleanly without them. No benchmark results are generated without clips and a configured server.

# Phase 3.1 decisions

- Phase 3.1 supersedes the Phase 3 danger-list union. Only the deterministic extractor can produce danger signs. External negation applies to both single-word and multiword matches. Internal negation in recognised phrases such as “baby is not moving” remains part of the positive phrase. The warning asks the user to review the record before saving. New Tamil and Hindi warning lines **require native-speaker review**.
- Grounding checks whole quoted spans within the rules draft's source segment. Existing category, place, service and activity rules must support the corresponding canonical value. Evidence must support each proposed service individually. Date evidence must contain the cited spoken phrase, which is passed to the deterministic parser. Numeric evidence must identify one value within the accepted range. A beneficiary quote must match an alias and resolve to the proposed ID, optionally using husband or village evidence.
- With multiple rule drafts, the model must identify a unique resolved draft by ID and locally supported identity. There is no index fallback, and ambiguous rule drafts are skipped. Model proposals cannot create extra drafts alongside rule drafts. Multiple unsegmented proposals without a rules draft are discarded. Nonempty rules values, including an existing service list, are retained.
- Confirmations use a standard-library random token, store only token and payload digests in application memory, and expire after 10 minutes. A lock guards validation and consumption through the database commit. A rollback leaves the token available. The idempotency lookup precedes the confirmation check for replays. The UI holds tokens only in transient state and clears them on save, correction, cancellation or expiry.
- The protocol verifies that the server parsed a deterministic affirmative interaction for the bound payload. It does not authenticate users or prove that a physical person spoke. The tap path sends the same localized affirmative text to the server without adding a second screen. Pending tokens are lost on restart.
- Pre-existing cloud tests that expected generic activity evidence or a model-added danger sign now assert rejection. Positive field-fill and retry coverage remain, and the Phase 1 fixtures were not changed.

# Release 1 packaging decisions

- The Compose topology and application startup code already match the one-service design. The runtime image now checks that the copied frontend entry point exists. Build context exclusions cover environment-file variants, local databases, benchmark audio and temporary files.
- The release smoke uses the committed F01 expectation and the documented confirmation protocol. It checks local HTML and asset content types, then verifies the saved follow-up remains retrievable after an isolated restart. The clean-clone entry point uses an explicit empty Compose env file and cleans up only its own test project.
- A native Docker build exposed that root-only exclusions still copied nested host dependencies and assets. Recursive Docker ignore patterns keep the container's Linux-installed frontend dependencies and generated assets independent of the developer checkout.

# Release 2 voice recovery decisions

- A mic action enables automatic listening after spoken prompts during that interaction. The text-only Demo does not open the microphone by itself. Browser recognition failures, including unsolicited aborts, return control to the dialogue.
- The 25-second recording limit still applies. Cloud capture also bounds the permission wait and closes a late media stream. Cloud transcription shows the existing processing copy and Stop cancels the upload without interpreting or saving.
- Browser and cloud playback have a 30-second per-line watchdog when the provider fails to report completion. A cloud playback timeout uses the existing built-in fallback. These bounds were tested with simulated browser events, separate from physical microphone and provider quality checks.

### Release 2.1 microphone boundaries

Keyless Tamil uses the browser Web Speech API with the ta-IN locale. Recognition
owns capture. The browser can send audio to its speech service. NamKural sends
final text to /api/interpret and does not open a second capture stream for the
waveform. A second mic tap cancels listening or cloud upload and discards late
results. Interim recognition text is display-only.

Sarvam STT uses an application-owned MediaRecorder and sends the clip through
/api/stt. The server parses the upload in memory and sends it with recognition
hints to Sarvam. Sarvam TTS sends reply text to Sarvam. Groq receives transcripts
and candidate context on eligible interpretation turns when configured. No
provider retention behavior was verified. Normal HTTP request logs contain the
method, path and status. A confirmed visit retains its source transcript in the
existing visit record. This release adds no audio or transcript storage.

A browser recognition network error identifies the failed speech-service
communication. Permission, input level, and the underlying connectivity cause
require independent desktop checks. A live getUserMedia stream would verify
device access for that origin, while Web Speech owns its own capture path.

### Voice Core v1

The app defaults to one MediaRecorder turn and analyses the same stream.
The configurable silence threshold defaults to eight seconds of quiet after
speech, with a 200 ms hangover. Users can finish manually or discard the turn
at any time before interpretation. The two-minute cap is shown while recording
and the UI warns 15 seconds before finishing. Keyless startup offers typed Demo.
Browser speech is an explicit Settings fallback with browser-managed endpointing.
Only the final transcript reaches interpretation. Prompts finish before the
worker starts the next turn. The UI does not auto-restart capture.

The new interpretation option avoids inferring identity from a health category
or age. Older API callers, including the protected F01 fixture, preserve their
existing contract. The server retains the original source text and existing
field-confidence metadata. Live fields distinguish recognized data from
missing values and unresolved identity.

Cloud audio stays in NamKural memory. Sarvam REST receives short clips. Longer
clips use Sarvam Batch, including signed provider storage for the upload and
result. Provider retention and deletion behaviour are unverified. The server
does not log signed URLs, audio, transcripts, or provider response bodies.
Groq can receive the transcript and minimal candidate context on eligible
turns. Existing confirmed visit transcript storage and the TTS response cache
remain in use. Bulbul v3 Ishita is the new default candidate with pace 0.95.
Display lines are reused for TTS with Tamil pronunciation substitutions.

### Voice Core v1.1 transcript and identity review

Complete-turn Sarvam requests use domain vocabulary only. Legacy synthetic-demo
requests retain fixed synthetic hints. No request reads the register for speech
hints. The app carries a recognized mention even when identity is unresolved.
Candidate selection uses the matching IDs or an explicitly typed local search.
An edited transcript starts interpretation again and requires a new confirmation.
The original transcript is retained in the active dialogue only.

Capture still uses WebM/Opus, one stream, the existing recorder finalization
sequence and eight-second silence setting. Supported microphone constraints are
requested as preferences. Low and clipped signal indicators are advisory.


### Groq structured extraction v1

The optional server provider receives the finalized transcript and language
hint. Transcript text can contain spoken names and health information.
Groq receives no audio, register records, or visit history. Provider retention
and deletion are unverified. One bounded strict response is validated with
Pydantic and transcript grounding. There is no retry into a looser schema.
Deterministic identity, dates, negation, safety, confirmation, and save
remain authoritative. A conflicting supported scalar leaves the rules value
visible and requires clarification before confirmation. Multiple visit drafts
remain rules-only because the server cannot safely assign model proposals
across people without stronger attribution.

The unchanged Phase 3 provider tests include superseded assertions about
key-only activation, sending registry candidates, and retrying after a
provider failure or schema rejection. The v1 tests exercise the new contract.

### Care Companion v1

The existing follow-up table is the only timeline. On legacy databases an
in-transaction copy retains the existing IDs, visits, beneficiaries, due
dates and reminders while allowing standalone and referral-linked tasks.
Task changes record before and after snapshots. A referral's original source
and expected date survive rescheduling and attendance reporting.

The kit starts empty. A local item has a unit and may have a threshold,
batch and expiry. Movements update stock through the ledger and require
explicit approval. Adjustments and discards retain a reason. These features
record administrative facts and do not generate clinical schedules or advice.

The existing complete-utterance pipeline sends a finalized turn to the
deterministic care router before optional Groq. Matched commands never
go to Groq. The same microphone and typed Demo can answer clarification and
confirm a care draft. No capture or synthesis configuration was changed.

## Responsive frontend revamp

- Use one navigation component for the mobile bottom bar and the desktop rail. Its microphone action calls the existing voice controller.
- Translate new interface labels through the existing language dictionaries. Use platform fonts for Tamil and Devanagari.
- Use measured audio level for waveform bars. The listening panel shows status and controls when the provider supplies no audio-level data.
- Keep deterministic safety wording and existing review and persistence flows.

## Hackathon release

- Keep the default port and one-container architecture. Verify with a clean committed clone, empty provider configuration, and dedicated Compose volume.
- Keep desktop navigation in DOM order so keyboard focus follows the visible buttons.
