import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { browserStt } from '../voice/browserStt'
import { browserTts } from '../voice/browserTts'
import { sarvamStt } from '../voice/sarvamStt'
import { sarvamTts } from '../voice/sarvamTts'
import { initialState, reduce } from '../dialogue/reducer'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function receiver() {
  return { onInterim: vi.fn(), onFinal: vi.fn(), onSilence: vi.fn(), onError: vi.fn(), onProcessing: vi.fn() }
}

function stubRecognition() {
  const recognition = { start: vi.fn(), stop: vi.fn(), abort: vi.fn() }
  vi.stubGlobal('SpeechRecognition', class { constructor() { return recognition } })
  return recognition as typeof recognition & {
    onerror(event: { error: string }): void
    onend(): void
    lang: string
  }
}

it.each([
  ['not-allowed', 'denied'], ['audio-capture', 'no-mic'], ['network', 'network'], ['aborted', 'other'],
])('ends browser recognition after %s with %s', (error, expected) => {
  const recognition = stubRecognition()
  const handlers = receiver()
  browserStt().start({ lang: 'ta', maxMs: 25_000 }, handlers)
  expect(recognition.lang).toBe('ta-IN')
  recognition.onerror({ error })
  recognition.onend()
  expect(handlers.onError).toHaveBeenCalledExactlyOnceWith(expected)
  expect(handlers.onFinal).not.toHaveBeenCalled()
  expect(handlers.onSilence).not.toHaveBeenCalled()
})

it('stops browser capture at 25 seconds and recovers if recognition does not end', () => {
  const recognition = stubRecognition()
  const handlers = receiver()
  browserStt().start({ lang: 'en', maxMs: 25_000 }, handlers)
  expect(recognition.lang).toBe('en-IN')
  vi.advanceTimersByTime(24_999)
  expect(recognition.stop).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(recognition.stop).toHaveBeenCalledOnce()
  vi.advanceTimersByTime(500)
  expect(recognition.abort).toHaveBeenCalledOnce()
  expect(handlers.onSilence).toHaveBeenCalledOnce()
})

it('silences late callbacks from an explicitly aborted browser session', () => {
  const recognition = stubRecognition()
  recognition.abort.mockImplementation(() => recognition.onerror({ error: 'aborted' }))
  const handlers = receiver()
  const provider = browserStt()
  provider.start({ lang: 'en', maxMs: 25_000 }, handlers)
  provider.abort()
  recognition.onend()
  expect(recognition.abort).toHaveBeenCalledOnce()
  expect(handlers.onError).not.toHaveBeenCalled()
  expect(handlers.onSilence).not.toHaveBeenCalled()
})

it('releases the conversation when browser playback never completes', () => {
  const cancel = vi.fn()
  vi.stubGlobal('speechSynthesis', { getVoices: () => [{ lang: 'ta-IN' }], cancel, speak: vi.fn() })
  vi.stubGlobal('SpeechSynthesisUtterance', class {})
  const onDone = vi.fn()
  browserTts().speak(['வணக்கம்'], 'ta', { onDone })
  vi.advanceTimersByTime(30_000)
  expect(onDone).toHaveBeenCalledOnce()
  expect(cancel).toHaveBeenCalledTimes(2)
})

it('falls back and completes when cloud audio playback emits no terminal event', async () => {
  const onFailure = vi.fn()
  const onDone = vi.fn()
  const pause = vi.fn()
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => new Blob(['test']) })))
  vi.stubGlobal('Audio', class { play = vi.fn(async () => {}); pause = pause })
  const builtin = { id: 'test', isSupported: () => true, hasVoice: () => true, stop: vi.fn(),
    speak: vi.fn((_lines, _lang, handlers) => handlers.onDone()) }
  sarvamTts(builtin, onFailure).speak(['வணக்கம்'], 'ta', { onDone })
  await vi.advanceTimersByTimeAsync(0)
  await vi.advanceTimersByTimeAsync(30_000)
  expect(pause).toHaveBeenCalledOnce()
  expect(onFailure).toHaveBeenCalledOnce()
  expect(builtin.speak).toHaveBeenCalledOnce()
  expect(onDone).toHaveBeenCalledOnce()
})

it('closes a late cloud microphone stream after the permission wait timed out', async () => {
  const stop = vi.fn()
  let grant!: (stream: object) => void
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => new Promise(resolve => { grant = resolve }) } })
  vi.stubGlobal('MediaRecorder', class {})
  vi.stubGlobal('AudioContext', class {})
  const handlers = receiver()
  sarvamStt().start({ lang: 'ta', maxMs: 25_000 }, handlers)
  await vi.advanceTimersByTimeAsync(25_000)
  expect(handlers.onError).toHaveBeenCalledExactlyOnceWith('no-mic')
  grant({ getTracks: () => [{ stop }] })
  await Promise.resolve()
  expect(stop).toHaveBeenCalledOnce()
  expect(handlers.onFinal).not.toHaveBeenCalled()
})

it('cancels audio processing without initiating a save or retry', () => {
  const state = { ...initialState('ta'), phase: 'listening' as const, afterSpeak: 'listen' as const }
  const result = reduce(state, { type: 'CANCEL_AUDIO' })
  expect(result.state).toMatchObject({ phase: 'idle', paused: true, afterSpeak: 'none' })
  expect(result.effects).toEqual([{ type: 'stopAudio' }])
})

it('releases cloud capture before upload and aborts a pending upload without delivering a result', async () => {
  const trackStop = vi.fn()
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop: trackStop }] }) } })
  vi.stubGlobal('AudioContext', class {
    resume = async () => {}
    close = async () => {}
    createAnalyser = () => ({ fftSize: 1024, getFloatTimeDomainData: vi.fn() })
    createMediaStreamSource = () => ({ connect: vi.fn() })
  })
  vi.stubGlobal('MediaRecorder', class {
    static isTypeSupported = () => true
    mimeType = 'audio/webm;codecs=opus'
    state = 'inactive'
    ondataavailable?: (event: { data: Blob }) => void
    onstop?: () => void
    start() { this.state = 'recording' }
    stop() {
      this.state = 'inactive'
      this.ondataavailable?.({ data: new Blob(['synthetic'], { type: this.mimeType }) })
      this.onstop?.()
    }
  })
  let uploadSignal: AbortSignal | undefined
  const fetch = vi.fn((_path: string, init: RequestInit) => {
    expect(trackStop).toHaveBeenCalled()
    expect(handlers.onProcessing).toHaveBeenCalled()
    uploadSignal = init.signal ?? undefined
    return new Promise((_resolve, reject) => uploadSignal?.addEventListener('abort', () => reject(new Error('aborted'))))
  })
  vi.stubGlobal('fetch', fetch)
  const handlers = receiver()
  const provider = sarvamStt()
  provider.start({ lang: 'ta', maxMs: 25_000 }, handlers)
  await vi.advanceTimersByTimeAsync(0)
  provider.stop()
  expect(fetch).toHaveBeenCalledOnce()
  provider.abort()
  await vi.advanceTimersByTimeAsync(0)
  expect(uploadSignal?.aborted).toBe(true)
  expect(handlers.onFinal).not.toHaveBeenCalled()
  expect(handlers.onError).not.toHaveBeenCalled()
})
