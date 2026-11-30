# P0 voice reliability regression

## Baseline

Development checkout: `outputs/NamKural`. Starting branch `fix/voice-interpretation-beneficiary-flow` at `5001711` was clean and includes the Phase 1 profile commit `365ebed`. Port 18011 is served by Compose project `namkural-profile-local`, container `namkural-profile-local-app-1`, image `sha256:1c4dafa0ef8ca47926c481bd06fe26fe765d69cc796b398a2ccc57212153d536`. Docker labels link it to this checkout; it runs the older profile build, not the starting branch or this fix. Its health returned both keys present, Sarvam selected, and rules interpretation. No production container was restarted.

## Findings

- The older frontend aggregated failures across STT and TTS and only reset its breaker at exactly one failure. Two failures could leave browser selection in place indefinitely. The provider health endpoint reported configuration only. Live HTTP checks on the older instance in the prior investigation returned transient 504s before both modes succeeded. This supports a timeout and stale-client-state failure, not an invalid key diagnosis.
- The original care-first return discarded visit drafts when a phrase was misclassified as a care command. Starting commit already fixed the main case but only split independently marked actions. A separately dated reminder without “also” could overwrite the visit date because date extraction selected the last date. Explicit move and cancel classification from the starting fix is retained; completion requires an explicit completed-action term.
- Extracted fields were rendered in read-only cards and only a small subset had correction prompts. The new form uses the actual register, displays duplicate spouse/village/category context, distinguishes existing register information from the visit, and routes applied edits through the existing confirmation reducer. Changes invalidate any prior token. No schema or write API change was made.

## Evidence

- Backend: 384 passed. Frontend: 110 passed. TypeScript and production build passed.
- Mocked provider coverage: short STT once-retry on timeout and 503, both successful providers, independent failures and later recovery, no retry on auth/input/rate limits, sanitized responses, and numeric Retry-After propagation.
- Isolated browser: submitted a mixed Tamil/Tanglish note through typed Demo. The form retained the positive headache and did not check bleeding. Edited seven months to eight, selected Lakshmi, and confirmed. The Saved screen displayed eight months and a linked reminder. The separately dated reminder opened as its own review. A standalone reminder also rendered as Create with PHC/date and two beneficiary choices.
- Existing tests still cover login/profile, confirmation-token binding, idempotency, and persistence. No physical microphone, live Sarvam request on the patched build, human listening, or full screen-reader test was performed.

## Limits

REST provider calls retry once with a short delay. Batch jobs are not restarted automatically, because a timeout can leave a job running. Health readiness is the last observed request outcome, not a paid provider probe. Numeric rate-limit guidance is forwarded and a 429 is never automatically retried. Observations and negations are visible in the original transcript; no new clinical fields or categories were introduced. The separate-action parser handles explicit markers and dated reminder clauses, not arbitrary free-form segmentation. Browser QA used isolated seeded data; no acceptance databases were touched.
