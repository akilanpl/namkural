# NamKural Phase 1 contracts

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
  "today": "2026-12-02"
}
```

### POST /api/visits

Provide an `idempotency_key` of 8–64 ASCII letters, digits, underscores or hyphens, exactly one of `beneficiary_id` or `create_beneficiary` (object with `name`, `category`, optional `village`), and `activity`. Optional additional fields are `visit_date`, `category`, `services_given`, `danger_signs`, `gestation_or_age_months`, `next_visit_date`, `next_visit_place`, `transcript`, `language`, `today`, and `now`.

```json
{"idempotency_key":"demo-visit-01","beneficiary_id":8,"activity":"follow_up","next_visit_date":"2026-12-08","today":"2026-12-02","now":"2026-12-02T10:00:00+05:30"}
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
