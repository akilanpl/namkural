# NamKural API contracts

## Enums

| Field | Canonical values |
| --- | --- |
| Category | `pregnant`, `newborn`, `child`, `tb`, `other` |
| Activity | `anc_visit`, `immunisation`, `follow_up`, `awareness`, `referral` |
| Services, in extraction order | `iron_tablet`, `folic_acid`, `calcium`, `tt_injection`, `bcg`, `opv`, `pentavalent`, `mr_vaccine`, `vitamin_a`, `ors`, `bp_check`, `weight_check`, `tb_medicine` |
| Danger signs | `bleeding`, `convulsions`, `severe_headache`, `no_fetal_movement`, `newborn_fever` |
| Places | `PHC`, `CHC`, `SubCentre`, `Anganwadi`, `Hospital` |
| Language | `ta`, `hi`, `en` |
| Follow-up activities | `anc_visit`, `immunisation`, `follow_up` |

## VisitDraft

| Field | Type |
| --- | --- |
| `beneficiary_id` | Integer or null |
| `beneficiary_name` | String or null |
| `category` | Category or null |
| `gestation_or_age_months` | Integer or null |
| `activity` | Activity or null |
| `services_given` | Array of services |
| `danger_signs` | Array of danger signs |
| `visit_date` | Date |
| `next_visit_date` | Date or null |
| `next_visit_place` | Place or null |
| `field_confidence` | Map from populated visit data fields to scores from 0 to 1 |
| `missing` | Ordered array of missing required fields |
| `ambiguous` | Empty object, or `{"beneficiary":[{"id":1,"name":"Lakshmi","husband_name":"Murugan","village":"Pudur","category":"pregnant"}]}` with one entry per remaining candidate |
| `source_text` | Original segment text |

Required draft fields are checked in order `beneficiary`, `category`, `activity`, then `next_visit_date` for a follow-up activity. The engine uses every language lexicon regardless of the hint. Unknown fields are null. An unambiguous beneficiary can supply the category with confidence 0.7 when explicit category evidence is absent. Visit date defaults to the evaluation day.

## Endpoints

Requests and responses use UTF-8 JSON. Request logs contain the HTTP method, URL path, and status.

### GET /api/health

No request body. Example 200 response:

```json
{"status":"ok","app":"namkural","version":"0.1.0","db":"ok","keys":{"sarvam":false,"groq":false},"now":"2026-12-02T10:00:00+05:30"}
```

Key flags indicate whether the corresponding environment variables are non-empty.

### GET /api/beneficiaries

No request body. Returns all beneficiaries. Example response shape with one row:

```json
[{"id":8,"name":"Sunita","aliases":["Sunita","சுனிதா","सुनीता"],"category":"pregnant","village":"Ward 5","husband_name":"Rajesh","husband_aliases":[],"gestation_or_age_months":3}]
```

### POST /api/interpret

The required `transcript` accepts up to 2,000 characters, the required `language` is a language hint, and optional `today` is a date. The endpoint reads beneficiaries and returns drafts without database writes.

Optional `context` carries a `draft` using the VisitDraft schema and an `asking_field` from `beneficiary`, `category`, `gestation_or_age_months`, `activity`, `next_visit_date`, `confirm`, or `correction_field`. Include the most recently returned draft for each turn. The client holds the dialogue draft. The server holds short-lived confirmation state in memory.

- `intent` is `record_visit`, `answer`, `confirm_yes`, `confirm_no`, `command`, or `unknown`.
- `command` is null or `stop`, `back`, `repeat`, or `cancel`. Commands take priority and require at most three tokens.
- `correction_field` is null or one of the five editable fields. It can be supplied with `confirm_no` or as the answer to `correction_field`.
- `answered` is true when the requested field was resolved, including correction field selection. Confirmation intent is separate from this flag.
- Field answers return the merged draft in `drafts[0]` even when unresolved. The asked field may change. Other fields fill gaps, while services and danger signs merge as unique values. An unresolved beneficiary answer may return a narrower candidate set. Other contextual intents return an empty drafts array.
- A context with no asking field yields `unknown` unless the short-command rule applies. Without context, a normal extraction yields `record_visit` when any drafts exist.
- A no synonym anywhere takes priority over a yes synonym within the first three tokens. Confirmation interpretation never writes a visit.
- When `asking_field` is `confirm`, include `context.final_visit` with the exact proposed save payload, including its idempotency key and omitting the token. On deterministic `confirm_yes`, the server checks the draft is complete, unambiguous, matches the payload, and passes visit validation. Only then can the response include an opaque `confirmation_token`. The endpoint may return `confirmation_error` with `code: "validation_failed"`, `missing`, and `invalid` for a correctable invalid visit. An intent alone does not authorize saving.

```json
{"transcript":"Sunita follow-up","language":"en","today":"2026-12-02"}
```

Example 200 response with the test clock enabled:

```json
{
  "drafts": [{
    "beneficiary_id": 8,
    "beneficiary_name": "Sunita",
    "category": "pregnant",
    "gestation_or_age_months": null,
    "activity": "follow_up",
    "services_given": [],
    "danger_signs": [],
    "visit_date": "2026-12-02",
    "next_visit_date": null,
    "next_visit_place": null,
    "field_confidence": {"beneficiary_id":1,"beneficiary_name":1,"category":0.7,"activity":1,"services_given":1,"danger_signs":1,"visit_date":1},
    "missing": ["next_visit_date"],
    "ambiguous": {},
    "source_text": "Sunita follow-up"
  }],
  "engine": "rules",
  "warnings": [],
  "today": "2026-12-02",
  "intent": "record_visit",
  "command": null,
  "correction_field": null,
  "answered": false
}
```

### POST /api/visits

Provide an `idempotency_key` of 8–64 ASCII letters, digits, underscores or hyphens, exactly one of `beneficiary_id` or `create_beneficiary` (object with `name`, `category`, optional `village`), and `activity`. For a new save, also provide the `confirmation_token` returned by the affirmative interpretation request. Optional additional fields are `visit_date`, `category`, `services_given`, `danger_signs`, `gestation_or_age_months`, `next_visit_date`, `next_visit_place`, `transcript`, `language`, `today`, and `now`.

```json
{"idempotency_key":"demo-visit-01","beneficiary_id":8,"activity":"follow_up","next_visit_date":"2026-12-08","today":"2026-12-02","now":"2026-12-02T10:00:00+05:30","confirmation_token":"<token returned by interpret>"}
```

The visit date defaults to today, the category defaults to the selected beneficiary's category, and omitted arrays default to empty. Visit dates may be up to 30 days in the past. Follow-up activities require a next date, and any next date must be strictly after the visit date. The age or gestation range is 1–10 months for pregnant beneficiaries and 0–60 months otherwise, based on the effective visit category.

New keys return 201 with the saved visit and the follow-up row when a next date was supplied. A retry returns 200 with the original rows and `duplicate: true`. Creating a beneficiary, saving a visit, adding its follow-up, and applying any age or gestation update succeed or fail in a single transaction.

```json
{
  "duplicate":false,
  "visit":{"id":15,"idempotency_key":"demo-visit-01","beneficiary_id":8,"visit_date":"2026-12-02","category":"pregnant","activity":"follow_up","services_given":[],"danger_signs":[],"gestation_or_age_months":null,"next_visit_date":"2026-12-08","next_visit_place":null,"transcript":null,"language":null,"created_at":"2026-12-02T10:00:00+05:30"},
  "followup":{"id":15,"visit_id":15,"beneficiary_id":8,"due_date":"2026-12-08","place":null,"status":"open","reminder_times":["2026-12-07T08:00:00+05:30","2026-12-08T08:00:00+05:30"],"done_at":null}
}
```

Save workflow:

1. Interpret the original visit and resolve any missing fields. Build the final save payload and reserve its idempotency key.
2. Submit the affirmative answer (spoken, typed, or the affirmative tap) to `POST /api/interpret` with the completed draft, `asking_field: "confirm"`, and `final_visit`.
3. Pass the returned token with the same payload to `POST /api/visits` within 10 minutes. The token binds the visit, its idempotency key, and the effective visit date and category. A successful new write consumes it. A failed transaction leaves it usable until expiry.
4. An already committed idempotency key returns the original record without requiring an active token. A new visit uses a separate key and affirmative interaction.

For a new save with valid visit fields, missing, unknown, expired, mismatched, or consumed tokens return HTTP 409 with `{"error":{"code":"confirmation_required"}}`, or respectively `confirmation_invalid`, `confirmation_expired`, `confirmation_mismatch`, or `confirmation_consumed`. Expired entries may already have been purged and then report `confirmation_invalid`. A restart clears pending tokens. Both cases require confirmation again. Tokens never appear in the visit or health response. Confirmation establishes that the server processed an affirmative interaction for a bound payload. It does not authenticate a caller or verify who spoke.

Example 422 response:

```json
{"error":{"code":"validation_failed","missing":["next_visit_date"],"invalid":{"beneficiary_id":"not_found"}}}
```

Validation reasons are `provide_one`, `not_found`, `must_be_after_visit_date`, `in_future`, `too_old`, `out_of_range`, `unknown_value`, or `invalid_format` for malformed request fields.

### GET /api/followups

Example request `GET /api/followups?status=upcoming&today=2026-12-02`. The default `status` is `all`. Filters accept `all`, `open`, `done`, `overdue`, `due_today` and `upcoming`. Open follow-ups are bucketed relative to today. Completed rows always use the `done` bucket. Results are ordered by due date and then ID. Example response shape with one row:

```json
[{"id":15,"visit_id":15,"beneficiary_id":8,"beneficiary_name":"Sunita","activity":"follow_up","due_date":"2026-12-08","place":null,"status":"open","bucket":"upcoming","reminder_times":["2026-12-07T08:00:00+05:30","2026-12-08T08:00:00+05:30"],"danger_signs":[]}]
```

## Time

Dates use `YYYY-MM-DD`. Timestamps use ISO 8601 with the Asia/Kolkata offset. Request clock overrides apply only with `ALLOW_TIME_OVERRIDE=true`. Relative dates resolve after today and the last future expression wins. Yesterday expressions set the visit date. Month quantities never set a date.

Reminders are stored for 08:00 IST the day before and the day of the due date. A save drops any reminder time at or before now. Seed rows retain both historical reminder times.

## Optional cloud providers

`GET /api/health` also returns configured providers and the current IST-day usage. With both keys absent, the additions are:

```json
{"providers":{"stt":"browser","llm":"rules","tts":"browser"},"limits":{"daily_cap":400,"used_today":0}}
```

### POST /api/stt

Submit multipart fields `file` (audio, maximum 2 MiB) and `language` (`ta`, `hi`, or `en`). The server forwards the upload from memory to Sarvam with the requested locale, code-mix mode, and DB-derived keyterms. Recording stays below the vendor's 30-second limit when using the app. An empty recognition result is a successful response.

```json
{"transcript":"வணக்கம்","language_code":"ta-IN","engine":"sarvam"}
```

### POST /api/tts

Submit JSON such as `{"text":"வணக்கம்","language":"ta"}`. Text must contain 1–500 characters. The response is `audio/wav` with `X-Cache: hit` or `X-Cache: miss`. The cache uses the text, language, model, speaker, and pace as its key. A hit does not consume upstream quota.

### Cloud failures

Provider errors use `{"error":{"code":"…"}}`. Request validation can also return FastAPI's sanitized 422 details.

| Status | Code | Meaning |
| --- | --- | --- |
| 503 | `key_not_set` | Sarvam key absent |
| 413 | `too_large` | STT upload exceeds its limit |
| 422 | `invalid_upload` | Invalid STT multipart body or language |
| 429 | `rate_limited` | Upstream throttling or local per-IP rate limit |
| 429 | `cap_reached` | Local daily cap reached |
| 504 | `timeout` | Provider request timed out |
| 502 | `upstream_error` | Provider failed or returned unusable data |

### Interpretation metadata

Every `POST /api/interpret` response includes `llm` and `engine`. Example without keys:

```json
{"engine":"rules","llm":{"used":false,"model":null,"latency_ms":null,"fallback_reason":"no_key"}}
```

Groq runs only with `LLM_PROVIDER=groq` and a server-side key. A finalized initial or explicitly revised transcript can make one strict request. Contextual turns, commands, and empty transcripts skip Groq. The response may include sanitized model, HTTP status, latency, and fallback reason. `used: true` means Groq returned a structurally valid proposal; `engine: "rules+groq"` means grounding enriched the draft or identified a conflict that needs clarification. Per-field provenance is `rules`, `groq`, or `user_corrected`. Rules resolve identity and dates. Only rules extract danger signs.

### Server environment

| Variable | Default |
| --- | --- |
| `SARVAM_API_KEY`, `GROQ_API_KEY` | Empty |
| `GROQ_MODEL` | `openai/gpt-oss-120b` |
| `LLM_PROVIDER` | `rules` |
| `SARVAM_STT_MODEL` | `saaras:v4` |
| `SARVAM_TTS_MODEL` | `bulbul:v3` |
| `SARVAM_TTS_SPEAKER` | `ritu` |
| `SARVAM_TTS_PACE` | `0.95` |
| `CLOUD_RATE_PER_MIN` | `30` |
| `CLOUD_DAILY_CAP` | `400` |
| `STT_TIMEOUT_S`, `TTS_TIMEOUT_S` | `15` |
| `GROQ_TIMEOUT_SECONDS` | `6` |

The per-IP bucket is shared across upstream requests. The first forwarded IP takes precedence over the socket peer. The daily counter advances for actual upstream attempts, including retries, and resets at IST midnight or app restart.

### Voice Core turn options

- The browser app sends `explicit_identity: true` to `POST /api/interpret`.
  This mode uses registered identity evidence, leaves shared names ambiguous,
  and reports the current category only when supported by this dialogue. The
  flag defaults to false for existing API clients.
- `POST /api/stt?complete=true` accepts audio-only WebM/Opus from MediaRecorder,
  bounded to 4 MiB. It reads container timestamps and routes clips within the
  REST limit to REST and longer clips to Sarvam Batch. The recorder limit is
  two minutes. The server allows one second for encoder and timer overhead.
  The final response also reports `duration_ms` (a conservative container
  estimate) and `transport` (`rest` or `batch`). The original upload contract
  remains available for existing clients.

Voice Core drafts may include `beneficiary_mention` and `field_evidence`
(normalized snippets supporting extracted fields). These aid review and do
not grant confirmation or authorization. A mention may remain unresolved.

## Care Companion v1

- `GET /api/followups` is the shared list for visit-linked, standalone and
  referral follow-ups. Standalone work has a null visit ID. A row can be
  cancelled. Optional programme labels organize stored work and never
  generate a schedule.
- `GET /api/care/referrals` returns referral records and any linked task date.
  The originally reported expected date and original source are preserved.
- `GET /api/care/kit` reports ledger-derived balances and threshold warnings.
  `GET /api/care/kit/{id}/movements` returns the audit history for the item.
- `POST /api/interpret` accepts optional `care_actions: true` on a finalized
  turn. A recognized administrative command returns a draft and any missing
  field. `POST /api/care/resolve` resolves that field using register and
  pending-record IDs. Neither route writes.
- `POST /api/care/confirm` accepts the reviewed action and explicit
  approval. `POST /api/care/actions` writes the action using the returned
  token. Repeated identical idempotency keys return the original entity ID.
  Tokens bind the requested action to the current record and IST date.
