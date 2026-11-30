import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import type { Health, Interpretation } from '../api/types'
import { createController } from '../dialogue/controller'
import type { TtsProvider } from '../voice/types'
import { detectTurn, initialTurnVad } from '../voice/vad'

const utterance = 'Innikki Lakshmi veetukku ponen. Avanga ezhu maasam pregnant. Follow-up panninen. Adutha visit PHC-la.'
let rms = 0
const stopTrack = vi.fn()
const closeContext = vi.fn(async () => {})
const startRecorder = vi.fn()
const stopRecorder = vi.fn()
const getUserMedia = vi.fn(async () => ({ getTracks: () => [{ stop: stopTrack }] }))
const speak = vi.fn()
const tts: TtsProvider = { id: 'test', isSupported: () => true, hasVoice: () => true, stop: vi.fn(), speak }

function mockMedia() {
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  vi.stubGlobal('MediaRecorder', class {
    static isTypeSupported = () => true
    mimeType = 'audio/webm;codecs=opus'
    state = 'inactive'
    ondataavailable?: (event: { data: Blob }) => void
    onstop?: () => void
    start() { this.state = 'recording'; startRecorder() }
    stop() {
      this.state = 'inactive'
      stopRecorder()
      setTimeout(() => {
        this.ondataavailable?.({ data: new Blob(['synthetic clip'], { type: this.mimeType }) })
        this.onstop?.()
      }, 1)
    }
  })
  vi.stubGlobal('AudioContext', class {
    resume = async () => {}
    close = closeContext
    createMediaStreamSource = () => ({ connect: vi.fn() })
    createAnalyser = () => ({ fftSize: 1024, getFloatTimeDomainData: (samples: Float32Array) => samples.fill(rms) })
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  rms = 0
  mockMedia()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function start(cloud = true) {
  vi.spyOn(api, 'health').mockResolvedValue({ keys: { sarvam: cloud, groq: false }, now: '2026-11-29' } as Health)
  vi.spyOn(api, 'beneficiaries').mockResolvedValue([])
  vi.spyOn(api, 'followups').mockResolvedValue([])
  const controller = createController(undefined, tts, true)
  controller.start()
  await vi.advanceTimersByTimeAsync(0)
  return controller
}

function mockInterpret() {
  return vi.spyOn(api, 'interpret').mockImplementation(() => new Promise<Interpretation>(() => {}))
}

it('keeps recording across pauses and interprets exactly once only after manual finish', async () => {
  const controller = await start()
  const interpret = mockInterpret()
  const save = vi.spyOn(api, 'save')
  const upload = vi.fn(async (_url: string) => ({ ok: true, json: async () => ({ transcript: utterance }) }))
  vi.stubGlobal('fetch', upload)
  expect(getUserMedia).not.toHaveBeenCalled()
  controller.mic()
  controller.mic()
  await vi.advanceTimersByTimeAsync(140)
  await vi.advanceTimersByTimeAsync(7_000)
  expect(controller.getSnapshot().recording?.speech).toBe(false)
  for (const pause of [2000, 4000, 5000]) {
    rms = 0.025
    await vi.advanceTimersByTimeAsync(600)
    rms = 0
    await vi.advanceTimersByTimeAsync(pause)
    expect(controller.getSnapshot()).toMatchObject({ listening: true, processingAudio: false, recording: { speech: true } })
    expect(interpret).not.toHaveBeenCalled()
    expect(upload).not.toHaveBeenCalled()
    expect(speak).not.toHaveBeenCalled()
  }
  controller.finish()
  controller.finish()
  expect(controller.getSnapshot()).toMatchObject({ listening: false, processingAudio: true })
  await vi.advanceTimersByTimeAsync(10)
  expect(startRecorder).toHaveBeenCalledOnce()
  expect(stopRecorder).toHaveBeenCalledOnce()
  expect(stopTrack).toHaveBeenCalledOnce()
  expect(closeContext).toHaveBeenCalledOnce()
  expect(upload).toHaveBeenCalledOnce()
  expect(upload.mock.calls[0]?.[0]).toBe('/api/stt?complete=true')
  expect(interpret).toHaveBeenCalledExactlyOnceWith(utterance, 'ta', undefined, true, expect.any(AbortSignal))
  expect(save).not.toHaveBeenCalled()
  controller.stopAudio()
})

it('automatically finishes only after sustained silence following speech', async () => {
  const controller = await start()
  const upload = vi.fn(async () => ({ ok: true, json: async () => ({ transcript: '' }) }))
  vi.stubGlobal('fetch', upload)
  controller.mic()
  await vi.advanceTimersByTimeAsync(140)
  rms = 0.025
  await vi.advanceTimersByTimeAsync(600)
  rms = 0
  await vi.advanceTimersByTimeAsync(5000)
  rms = 0.025
  await vi.advanceTimersByTimeAsync(600)
  rms = 0
  await vi.advanceTimersByTimeAsync(8000)
  expect(upload).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(250)
  expect(upload).toHaveBeenCalledOnce()
  expect(controller.getSnapshot()).toMatchObject({ listening: false, state: { phase: 'idle', notice: 'speechSilent' } })
})

it.each(['cancel', 'unmount'])('discards a recording and late media events on %s', async action => {
  const controller = await start()
  const interpret = mockInterpret()
  const upload = vi.fn()
  vi.stubGlobal('fetch', upload)
  controller.mic()
  await vi.advanceTimersByTimeAsync(160)
  if (action === 'cancel') controller.cancel()
  else controller.stopAudio()
  await vi.advanceTimersByTimeAsync(200_000)
  expect(stopTrack).toHaveBeenCalledOnce()
  expect(closeContext).toHaveBeenCalledOnce()
  expect(upload).not.toHaveBeenCalled()
  expect(interpret).not.toHaveBeenCalled()
  expect(controller.getSnapshot().listening).toBe(false)
})

it.each([['NotAllowedError', 'micDenied'], ['NotFoundError', 'noMic']])('shows a retryable notice for %s', async (error, notice) => {
  const controller = await start()
  getUserMedia.mockRejectedValueOnce(new DOMException('', error))
  controller.mic()
  await vi.advanceTimersByTimeAsync(140)
  expect(controller.getSnapshot()).toMatchObject({ listening: false, state: { phase: 'idle', notice } })
})

it('keeps Demo available without silently opening browser recognition', async () => {
  const chromeRecognition = vi.fn()
  vi.stubGlobal('SpeechRecognition', chromeRecognition)
  const controller = await start(false)
  const interpret = mockInterpret()
  controller.mic()
  expect(controller.getSnapshot().state).toMatchObject({ phase: 'idle', demoOpen: true, notice: 'voiceUnavailable' })
  controller.dispatch({ type: 'DEMO_UTTERANCE', text: utterance, lang: 'ta' })
  expect(interpret).toHaveBeenCalledOnce()
  expect(getUserMedia).not.toHaveBeenCalled()
  expect(chromeRecognition).not.toHaveBeenCalled()
})

it('recognizes quieter speech above the adaptive floor and respects a configured interval', () => {
  let state = initialTurnVad
  for (let ms = 0; ms < 2000; ms += 50) state = detectTurn(state, ms, 0.001, 5000).state
  for (let ms = 2000; ms <= 2500; ms += 50) state = detectTurn(state, ms, 0.008, 5000).state
  expect(detectTurn(state, 7499, 0.001, 5000)).toMatchObject({ speech: true, ended: false })
  expect(detectTurn(state, 7700, 0.001, 5000)).toMatchObject({ speech: true, ended: true })
})

it('keeps unsupported recording separate from the browser fallback', async () => {
  vi.stubGlobal('MediaRecorder', undefined)
  const browser = vi.fn()
  vi.stubGlobal('SpeechRecognition', browser)
  const controller = await start()
  controller.mic()
  expect(controller.getSnapshot().state).toMatchObject({ phase: 'idle', notice: 'unsupported' })
  expect(getUserMedia).not.toHaveBeenCalled()
  expect(browser).not.toHaveBeenCalled()
})

it('never retries through browser speech after cloud transcription fails', async () => {
  const browser = vi.fn()
  vi.stubGlobal('SpeechRecognition', browser)
  const controller = await start()
  const interpret = mockInterpret()
  const response = vi.fn(async (_path: string) => ({ ok: false, json: async () => ({ error: { code: 'rate_limited' } }) }))
  vi.stubGlobal('fetch', response)
  controller.mic()
  await vi.advanceTimersByTimeAsync(140)
  controller.finish()
  await vi.advanceTimersByTimeAsync(1000)
  expect(controller.getSnapshot()).toMatchObject({ listening: false, processingAudio: false,
    state: { phase: 'idle', notice: 'cloudRateLimited', demoOpen: true } })
  expect(response.mock.calls.filter(([path]) => path !== '/api/health')).toHaveLength(1)
  expect(browser).not.toHaveBeenCalled()
  expect(interpret).not.toHaveBeenCalled()
  expect(speak).not.toHaveBeenCalled()
})

it('blocks another turn while uploading and ignores a result following cancellation', async () => {
  const controller = await start()
  const interpret = mockInterpret()
  let resolve!: (response: object) => void
  const upload = vi.fn((_url: string, _init: RequestInit) => new Promise<object>(done => { resolve = done }))
  vi.stubGlobal('fetch', upload)
  controller.mic()
  await vi.advanceTimersByTimeAsync(140)
  controller.finish()
  await vi.advanceTimersByTimeAsync(5)
  controller.mic()
  controller.dispatch({ type: 'DEMO_UTTERANCE', text: 'ஆமாம்', lang: 'ta' })
  controller.cancel()
  expect(upload.mock.calls[0][1].signal?.aborted).toBe(true)
  resolve({ ok: true, json: async () => ({ transcript: utterance }) })
  await vi.advanceTimersByTimeAsync(1000)
  expect(getUserMedia).toHaveBeenCalledOnce()
  expect(interpret).not.toHaveBeenCalled()
  expect(controller.getSnapshot()).toMatchObject({ processingAudio: false, state: { phase: 'idle' } })
})
