# Hackathon compliance

| Requirement | Status | Evidence and verification |
|---|---|---|
| Public GitHub repository | PASS | Anonymous GitHub repository API reported `public`. Unauthenticated raw requests for README, Compose, Dockerfile, and both application entry points returned HTTP 200. |
| One-command Compose setup | PASS | Clean committed clone, empty shell environment apart from Docker client settings, and `docker compose --env-file /dev/null -p namkural-final-hackathon-candidate up --build -d --wait`. One app became healthy with a dedicated named volume mounted at `/data`. |
| Port and rendered UI | PASS | Default host port 8000 reached the FastAPI app. Chrome rendered the React workspace and navigated to Follow-ups, Referrals, Medicine Kit and Profile. |
| Keyless startup | PASS | No `.env` in the clean clone. Both key-presence flags were false. The health endpoint returned HTTP 200 with rules interpretation and browser speech providers. |
| Environment template | PASS | Root `.env.example` documents the optional provider switches, models, rate limits and timeouts, data and test settings. Both credential values are empty. |
| Local data and secrets excluded | PASS | Ignore checks for `.env`, recordings and SQLite succeeded. Tracked file checks found none of those artifacts. A redacted historical pattern scan found one known unit-test confirmation-token fixture and no unresolved matches. Pattern scans cannot detect every secret format or personal data. |
| Approximately 300 authored lines | PASS | Diff against the first available project commit counted 5,128 added or replacement nonblank application lines. Method and scope below. |
| Original implementation | PASS | The diff contains the rule extractor, grounded model integration, complete-recording workflow, confirmation and care APIs, register resolution, multilingual React workspace and profile. |
| Responsive navigation and localization | PASS | Chrome checked Home, Follow-ups, Referrals, Medicine Kit and Profile in Tamil, Hindi and English at all six requested sizes. The width checks found no horizontal overflow. |
| Fresh live credentials and microphone acceptance | NOT VERIFIED | This release verification is keyless. The physical Tamil/Hindi acceptance commit is preserved in the release ancestry. |

## Original code evidence

The first available commit, `450a021e4f9da16f601d6be22302596692ce2b32`,
already contains a project-specific rules engine, API and simple frontend.
There is no earlier starter import in that repository history. To avoid
attributing its source to subsequent work, count only additions and
replacement lines since that commit:

| Source scope | Lines |
|---|---:|
| Backend implementation under `backend/app` | 2,003 |
| Frontend implementation under `frontend/src`, excluding tests | 3,125 |
| Backend and frontend tests and fixtures, counted separately | 3,402 |

Reproduce with `git diff -w --no-ext-diff --unified=0 450a021 HEAD -- <scope>`.
Count added lines after excluding diff headers, blank and comment-only lines.
The source count excludes dependencies, lockfiles, build products and tests.
It measures authored source changes visible in Git and does not independently
date or attribute every line. Examples include
`backend/app/providers/grounding.py`, `backend/app/routes/care.py`,
`frontend/src/dialogue/controller.ts` and `frontend/src/voice/sarvamStt.ts`.

See [the state machine audit](STATE_MACHINE_AUDIT.md) for recording cleanup,
confirmation and database safeguards.
