# Voice interpretation regression

## Running baseline

Port 18011 is served by Docker Compose project `namkural-profile-local`, container `namkural-profile-local-app-1`, image `sha256:1c4dafa0ef8ca47926c481bd06fe26fe765d69cc796b398a2ccc57212153d536`. Compose builds the development checkout at `outputs/NamKural` and maps host 18011 to app port 8000. The container runs the profile build from the starting checkout at `365ebed254c0bd96899a70a0b15f44f7fd69aaae`, with local Sarvam configuration, rules interpretation, and `namkural-profile-local_namkural_data` mounted at /data. Docker metadata identifies the checkout and image. There is no embedded commit label. This fix was tested separately and was not deployed to that container.

## Reproduction and results

The baseline was reproduced using the complete-voice request flags on isolated seeded TestClient databases. The exact reminder classified correctly as Create. The exact combined note preserved the headache with its recognized “veetukku” wording. The wrong Complete branch did reproduce on the spouse-qualified pregnancy and completed-follow-up note. “Move Lakshmi’s PHC follow-up to next Friday” became a visit instead of a reschedule.

The care preview previously returned before visit extraction and used a narrow set of visit markers. A note with valid visit facts plus a matching care keyword could therefore lose its visit draft entirely. The literal “move to” pattern also missed an intervening beneficiary/task phrase. Cancel lacked a classification and did not use open-task lookup. A real completion with no open task matching the beneficiary and supplied location continues to produce a no-task result, with a link to My Work.

New backend regression tests:
- `test_voice_followup_command_keeps_action_kind` (create, complete, reschedule, cancel)
- `test_reported_visit_is_not_a_task_completion` (two visit variants)
- `test_combined_visit_keeps_danger_and_single_linked_followup` (recognized and previously unrecognized visit wording)
- `test_separate_actions_are_queued_after_visit`
- `test_negation_and_unknown_identity`
- `test_existing_language_visit_smoke` (Hindi and English)
- `test_combined_confirmed_visit_creates_one_link_even_on_replay`

New frontend regression tests:
- `uses a labelled native select and keeps recorded age separate from the draft`
- `shows selected identity as existing register information`
- `labels a reminder as creation and offers the timeline for an unmatched completion`

The existing exact two-candidate test now checks native select options and still rejects an unrelated candidate. The confirmation correction route retains the existing reducer. Actual keyboard interaction, physical microphone input, human listening and a fresh live Groq probe were not exercised. Groq grounding and save authorization were unchanged.

Total: 375 backend and 108 frontend tests passed. TypeScript and production build passed.

## Boundaries

Separate care commands are queued with explicit “also” or “தனியாக” clause markers. Arbitrary unmarked multi-action dictation is not comprehensively segmented. Visit drafts are reviewed first, followed by the queued care actions. The short unqualified Lakshmi mention offers IDs 1 and 2. “Lakshmi wife of Murugan” supplies a unique spouse identifier and selects ID 1 for review, rather than treating the two identities as equally plausible. The user can change that selection before saving. Null task locations are not inferred to mean PHC.
