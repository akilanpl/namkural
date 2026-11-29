# Voice Core v1.1 synthetic audio check

Open a Sarvam-enabled local test instance with synthetic records. Paste
`scripts/voice_noise_benchmark.js` into desktop Chromium DevTools and call
`await voiceNoiseBenchmark()`. The test makes one TTS request, three STT
requests and three interpretation requests. It makes no save requests.
It generates WebM/Opus in memory from one synthetic Ishita Tamil utterance
with English terms. It varies the playback gain and mixes seeded filtered
noise. These simulations do not include recordings of a crowd or a road.

| Condition | Word edits / reference tokens | Extracted facts |
| --- | --- | --- |
| Quiet conversational | 3 / 14 (21.4% WER) | 4 / 4 |
| Quiet speech, simulated household noise | 3 / 14 (21.4% WER) | 4 / 4 |
| Simulated road/crowd noise | 4 / 14 (28.6% WER) | 4 / 4 |

The four checks are Lakshmi ambiguity, seven months pregnant, completed
follow-up, and PHC. All three live Sarvam REST calls returned HTTP 200.
The synthesized waveform was 8,062 ms and the server estimated the
recording at 8,217 ms in each condition, consistent with 150 ms of
intentional recording lead-in. No checked clause was lost. WER counts
script changes and other lexical differences. These are three variants
of the same utterance. Physical microphones, independent speakers,
actual crowds, and device noise suppression were outside this test.
