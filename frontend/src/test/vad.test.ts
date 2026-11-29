import { expect, it } from 'vitest'
import { detect, initialVad, SPEECH_START_RMS, END_RMS, HARD_STOP_MS, NO_SPEECH_TIMEOUT_MS } from '../voice/vad'

function run(end: number, level: (time: number) => number) {
  let state = initialVad
  const events: Array<[number, string]> = []
  for (let tMs = 0; tMs <= end; tMs += 50) {
    const outcome = detect(state, { tMs, rms: level(tMs) })
    state = outcome.state
    if (outcome.event) events.push([tMs, outcome.event])
  }
  return events
}

it('starts after 150 ms of sustained speech', () => {
  expect(run(300, t => t >= 100 ? SPEECH_START_RMS : 0)).toEqual([[250, 'speechStarted']])
})

it('endpoints after 1500 ms below the end threshold', () => {
  expect(run(2500, t => t < 500 ? SPEECH_START_RMS : END_RMS - 0.001))
    .toEqual([[150, 'speechStarted'], [2000, 'endpoint']])
})

it('times out after 6000 ms without speech', () => {
  expect(run(7000, () => 0)).toEqual([[NO_SPEECH_TIMEOUT_MS, 'noSpeech']])
})

it('rejects a speech burst shorter than 400 ms', () => {
  expect(run(6500, t => t < 350 ? SPEECH_START_RMS : 0))
    .toEqual([[150, 'speechStarted'], [NO_SPEECH_TIMEOUT_MS, 'noSpeech']])
})

it('hard stops after 25000 ms even with speech', () => {
  expect(run(26000, () => SPEECH_START_RMS)).toEqual([[150, 'speechStarted'], [HARD_STOP_MS, 'hardStop']])
})
