import { afterEach, expect, it, vi } from 'vitest'
import { sarvamStt } from '../voice/sarvamStt'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('uploads earlier and terminal dataavailable chunks together exactly once', async () => {
  vi.useFakeTimers()
  const final = vi.fn()
  const data = (text: string) => ({ data: new Blob([text], { type: 'audio/webm' }) })
  vi.stubGlobal('navigator', { mediaDevices: {
    getSupportedConstraints: () => ({ noiseSuppression: true }),
    getUserMedia: vi.fn(async () => ({ getTracks: () => [], getAudioTracks: () => [] })),
  } })
  vi.stubGlobal('AudioContext', class {
    resume = async () => {}
    close = async () => {}
    createAnalyser = () => ({ fftSize: 1024 })
    createMediaStreamSource = () => ({ connect: vi.fn() })
  })
  vi.stubGlobal('MediaRecorder', class {
    static isTypeSupported = () => true
    mimeType = 'audio/webm'
    state = 'inactive'
    ondataavailable?: (event: { data: Blob }) => void
    onstop?: () => void
    start() { this.state = 'recording'; this.ondataavailable?.(data('first ')) }
    stop() {
      this.state = 'inactive'
      setTimeout(() => {
        this.ondataavailable?.(data('last'))
        this.onstop?.()
        this.onstop?.()
      }, 5)
    }
  })
  const upload = vi.fn(async (_url: string, request: RequestInit) => {
    const clip = (request.body as FormData).get('file') as Blob
    expect(await clip.text()).toBe('first last')
    return { ok: true, json: async () => ({ transcript: 'complete result' }) }
  })
  vi.stubGlobal('fetch', upload)
  const provider = sarvamStt(true)
  provider.start({ lang: 'ta', maxMs: 120000 }, {
    onInterim: vi.fn(), onFinal: final, onError: vi.fn(), onSilence: vi.fn(),
  })
  await vi.advanceTimersByTimeAsync(0)
  provider.stop()
  provider.stop()
  expect(upload).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(10)
  expect(upload).toHaveBeenCalledOnce()
  expect(final).toHaveBeenCalledExactlyOnceWith({ text: 'complete result', confidence: null })
})
