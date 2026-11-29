import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import { createController } from '../dialogue/controller'
import type { Recognition, TtsProvider } from '../voice/types'

let recognition: Recognition & { start: ReturnType<typeof vi.fn>; abort: ReturnType<typeof vi.fn> }

beforeEach(() => {
  vi.useFakeTimers()
  recognition = { start: vi.fn(), stop: vi.fn(), abort: vi.fn() } as unknown as typeof recognition
  vi.stubGlobal('SpeechRecognition', class { constructor() { return recognition } })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function controller() {
  const tts: TtsProvider = {
    id: 'test', isSupported: () => true, hasVoice: () => true, stop: vi.fn(),
    speak: vi.fn(),
  }
  return createController(undefined, tts)
}

it.each([
  ['not-allowed', 'micDenied'],
  ['audio-capture', 'noMic'],
  ['service-not-allowed', 'speechBlocked'],
  ['network', 'speechNetwork'],
  ['aborted', 'speechInterrupted'],
])('returns to retryable idle state after %s', (error, notice) => {
  const app = controller()
  const interpret = vi.spyOn(api, 'interpret')
  const save = vi.spyOn(api, 'save')
  app.mic()
  vi.advanceTimersByTime(140)
  recognition.onerror?.({ error })
  expect(app.getSnapshot()).toMatchObject({ listening: false, state: { phase: 'idle', notice, demoOpen: true } })
  expect(interpret).not.toHaveBeenCalled()
  expect(save).not.toHaveBeenCalled()
  app.mic()
  vi.advanceTimersByTime(140)
  expect(recognition.start).toHaveBeenCalledTimes(2)
  expect(app.getSnapshot()).toMatchObject({ listening: true, state: { notice: null } })
})

it('uses Demo without starting capture when recognition is unsupported', () => {
  vi.stubGlobal('SpeechRecognition', undefined)
  vi.stubGlobal('webkitSpeechRecognition', undefined)
  const app = controller()
  const interpret = vi.spyOn(api, 'interpret').mockImplementation(() => new Promise(() => {}))
  app.mic()
  expect(app.getSnapshot()).toMatchObject({ listening: false, state: { phase: 'idle', notice: 'unsupported', demoOpen: true } })
  app.dispatch({ type: 'DEMO_UTTERANCE', lang: 'ta', text: 'வர செவ்வாய்' })
  expect(interpret).toHaveBeenCalledOnce()
  expect(recognition.start).not.toHaveBeenCalled()
})

it('ignores a late final result and end event after the mic button cancels', () => {
  const app = controller()
  const interpret = vi.spyOn(api, 'interpret')
  const save = vi.spyOn(api, 'save')
  app.mic()
  vi.advanceTimersByTime(140)
  app.mic()
  recognition.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: 'ஆமாம்' }], { isFinal: true })] })
  recognition.onend?.()
  vi.advanceTimersByTime(30_000)
  expect(recognition.abort).toHaveBeenCalledOnce()
  expect(recognition.start).toHaveBeenCalledOnce()
  expect(app.getSnapshot()).toMatchObject({ listening: false, state: { phase: 'idle', interim: '' } })
  expect(interpret).not.toHaveBeenCalled()
  expect(save).not.toHaveBeenCalled()
})

it.each(['no-speech', 'timeout'])('clears capture and never submits an interim result after %s', error => {
  const app = controller()
  const interpret = vi.spyOn(api, 'interpret')
  const save = vi.spyOn(api, 'save')
  app.mic()
  vi.advanceTimersByTime(140)
  recognition.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: 'ஆமாம்' }], { isFinal: false })] })
  if (error === 'timeout') vi.advanceTimersByTime(3000)
  else recognition.onerror?.({ error })
  expect(app.getSnapshot()).toMatchObject({ listening: false, state: { notice: 'speechSilent', interim: '' } })
  expect(interpret).not.toHaveBeenCalled()
  expect(save).not.toHaveBeenCalled()
})

it('does not open a second microphone stream or start recognition twice', async () => {
  const { browserStt } = await import('../voice/browserStt')
  const getUserMedia = vi.fn()
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  const provider = browserStt()
  const handlers = { onInterim: vi.fn(), onFinal: vi.fn(), onSilence: vi.fn(), onError: vi.fn(), onLevel: vi.fn() }
  provider.start({ lang: 'ta', maxMs: 25_000 }, handlers)
  provider.start({ lang: 'ta', maxMs: 25_000 }, handlers)
  expect(recognition.start).toHaveBeenCalledOnce()
  expect(getUserMedia).not.toHaveBeenCalled()
  provider.abort()
})
