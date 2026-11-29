# AGENTS.md - NamKural
Voice-first visit recording for ASHA workers (hackathon prototype). Demo language Tamil/Tanglish; second language Hindi/Hinglish; English supported.
## Hard rules
1. `docker compose up --build` must work on a clean machine with NO .env and NO API keys and show the main screen at http://localhost:8000.
2. Cloud features (Sarvam, Groq) are optional. Without keys show a calm neutral status, never an error.
3. One container: FastAPI serves the API and the built React app. SQLite in /data. No other services.
4. An LLM may only PROPOSE structured data. Only the backend validates and writes. Nothing is saved without explicit user confirmation.
5. Never invent values: unknown = null. No audio stored. No transcripts in logs. Synthetic data only.
6. docs/CONTRACTS.md is the source of truth for enums, schemas and endpoints. Change it only with a note in docs/DECISIONS.md.
7. backend/tests/fixtures/utterances.json is a specification. Never edit it to make a test pass.
8. No new dependency, endpoint or feature unless the current phase prompt lists it.
9. Do not ask questions. Pick the simplest option and log it in docs/DECISIONS.md.
10. Never claim something passed unless you ran it and saw it pass.
11. User-visible strings come only from frontend/src/i18n/strings.ts.
12. A new visit requires a one-use, server-issued confirmation token bound to the final payload. Existing idempotent retries return their original record.
13. Only deterministic rules can flag danger signs. Preserve negation and use neutral record-review wording without clinical instructions.
## Commands
Tests: scripts/test.sh | Run: docker compose up --build | Clean-clone check: scripts/clean_clone_test.sh
## Phases
1 Foundation + rules engine (done) | 2 Voice core flow (keyless, done) | 3 Cloud voice + grounded AI extraction (done, optional keys) | 4 Trust, failures, post-save value | 5 Ship
