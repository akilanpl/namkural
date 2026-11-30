# State machine audit

The React application subscribes to one controller snapshot. The pure reducer in
`frontend/src/dialogue/reducer.ts` owns the draft queue, missing field, current
phase, and final save payload. The controller runs audio and HTTP effects and
publishes lifecycle flags. Care actions have a separate, ordered review queue and
use their existing action-specific confirmation path.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Listening: microphone
    Idle --> Interpreting: typed Demo
    Listening --> Interpreting: final transcript
    Listening --> Idle: cancel new recording
    Listening --> Error: microphone or transcription error
    Error --> Listening: retry
    Error --> Interpreting: typed Demo
    Interpreting --> Clarifying: missing or ambiguous details
    Interpreting --> Confirming: complete draft
    Clarifying --> Interpreting: spoken or typed answer
    Clarifying --> Confirming: required details resolved
    Confirming --> Correcting: reject or edit
    Correcting --> Clarifying: detail requires clarification
    Correcting --> Confirming: corrected draft complete
    Confirming --> Saving: affirmative answer and server token
    Saving --> Saved: persisted record
    Saving --> Confirming: retryable save failure
    Saving --> Clarifying: field validation error
    Saved --> Listening: next recording
```

Audio upload and answer recording are orthogonal flags: the user can record an
answer to a clarification or confirmation while retaining the active draft.
Complete-turn mode rejects overlapping input while recording, uploading, speaking,
or extracting. The reducer ignores confirmation in the wrong phase and repeated
confirmation while saving. Validation failures reopen the applicable field.
Transient failures offer retry, typed Demo, or text when playback fails.

The controller invalidates stale callbacks with audio and interpretation
generations, aborts pending extraction and STT, and stops playback on cancellation
or component teardown. The Sarvam recorder closes media tracks and the audio context,
clears sampling and limit timers, discards chunks, and stops a late-arriving stream.
Speech detection and silence are measured locally. A browser speech provider may
segment a turn differently. Remote TTS revokes temporary object URLs. Browser TTS
has an end/error watchdog, so confirmations can remain disabled until playback
completes or times out.

Server-side grounding governs model proposals. Beneficiary matching uses the
register and asks about ambiguous names. Rules handle automatic danger-sign
recognition, including negation, and distinguish planned services from delivered
ones. Workers can explicitly edit reported fields. The interpretation endpoint
issues a short-lived confirmation token only after an affirmative turn and checks
the proposed payload against the reviewed draft. The visit endpoint validates
again and consumes a token bound to the final payload. An immediate SQLite
transaction protects the idempotency lookup and the visit/follow-up writes.
The original transcript is deliberately retained with a confirmed record. Request
middleware logs method, path and status. Audio is processed as transient input.

Coverage includes `reducer.test.ts`, `voiceCore.test.ts`,
`voiceRecovery.test.ts`, `completeRecording.test.ts`, `vad.test.ts` and backend
API, grounding, physical-campaign transcript regression and safety tests. These
cover cancellation and late events, recording limits, provider errors, repeated
confirmation, ambiguity, planned services, and duplicate saves. The release
browser exercise uses synthetic data. Live Sarvam, Groq, and physical microphone
transcription are outside the keyless run. The accepted physical baseline remains
`98a155d75a2a81cd230e0fd92e5a6c06ef0e36d9`.
