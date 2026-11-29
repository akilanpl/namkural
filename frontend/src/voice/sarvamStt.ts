import { detect, initialVad } from './vad'
import type { SttProvider } from './types'

export function sarvamStt(): SttProvider {
  let session: { stop(): void; abort(): void } | undefined
  return {
    id: 'sarvam-stt',
    isSupported: () => typeof MediaRecorder !== 'undefined' && typeof AudioContext !== 'undefined' &&
      typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia),
    start({ lang, maxMs }, handlers) {
      session?.abort()
      if (!this.isSupported()) return handlers.onError('cloud')
      const cancel = new AbortController()
      let stream: MediaStream | undefined
      let context: AudioContext | undefined
      let recorder: MediaRecorder | undefined
      let interval: ReturnType<typeof setInterval>
      let hard: ReturnType<typeof setTimeout>
      let finished = false
      const chunks: Blob[] = []
      let vad = initialVad
      let discard = false
      let stopping = false
      const cleanup = () => {
        clearInterval(interval)
        clearTimeout(hard)
        stream?.getTracks().forEach(track => track.stop())
        stream = undefined
        if (context) void context.close().catch(() => {})
        context = undefined
      }
      const finish = (callback: () => void) => {
        if (finished) return
        finished = true
        session = undefined
        cleanup()
        callback()
      }
      const stop = () => {
        if (recorder?.state === 'recording') {
          stopping = true
          try { recorder.stop() } catch { return failure() }
          cleanup()
          // Some recording failures never dispatch the final stop event.
          if (!finished && stopping) hard = setTimeout(failure, 2_000)
        } else if (!recorder) finish(handlers.onSilence)
      }
      session = { stop, abort: () => {
        cancel.abort()
        finish(() => { if (recorder?.state === 'recording') recorder.stop() })
      } }
      function failure(code?: string) {
        finish(() => handlers.onError('cloud', code))
      }
      async function upload() {
        if (finished) return
        if (discard || !chunks.length) return finish(handlers.onSilence)
        stopping = false
        clearTimeout(hard)
        handlers.onProcessing?.()
        const mime = recorder?.mimeType || chunks[0].type
        const audio = new Blob(chunks, { type: mime })
        const subtype = mime.split(/[\/;]/)[1] || 'webm'
        const form = new FormData()
        form.append('file', audio, 'visit.' + subtype)
        form.append('language', lang)
        try {
          const response = await fetch('/api/stt', {
            method: 'POST', body: form, signal: AbortSignal.any([cancel.signal, AbortSignal.timeout(20_000)]),
          })
          const data = await response.json()
          if (!response.ok || typeof data.transcript !== 'string') return failure(data.error?.code)
          finish(() => data.transcript.trim()
            ? handlers.onFinal({ text: data.transcript, confidence: null }) : handlers.onSilence())
        } catch {
          if (!cancel.signal.aborted) failure()
        }
      }
      // Permission requests can remain unanswered. A late stream is closed below.
      hard = setTimeout(() => finish(() => handlers.onError('no-mic')), maxMs)
      void (async () => {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
          })
          if (finished) return cleanup()
          clearTimeout(hard)
          context = new AudioContext()
          void context.resume().catch(() => {})
          const analyser = context.createAnalyser()
          analyser.fftSize = 1024
          context.createMediaStreamSource(stream).connect(analyser)
          const preferred = 'audio/webm;codecs=opus'
          recorder = new MediaRecorder(stream, MediaRecorder.isTypeSupported(preferred) ? { mimeType: preferred } : undefined)
          recorder.ondataavailable = ({ data }) => { if (data.size && !finished) chunks.push(data) }
          recorder.onerror = () => failure()
          recorder.onstop = () => {
            cleanup()
            void upload()
          }
          recorder.start()
          const samples = new Float32Array(analyser.fftSize)
          const start = performance.now()
          interval = setInterval(() => {
            analyser.getFloatTimeDomainData(samples)
            const rms = Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length)
            handlers.onLevel?.(Math.min(1, rms * 5))
            const result = detect(vad, { tMs: performance.now() - start, rms })
            vad = result.state
            if (result.event === 'noSpeech') discard = true
            if (result.event === 'endpoint' || result.event === 'hardStop' || discard) stop()
          }, 50)
          hard = setTimeout(stop, maxMs)
        } catch (error) {
          const name = error instanceof DOMException ? error.name : ''
          if (name === 'NotAllowedError' || name === 'SecurityError') finish(() => handlers.onError('denied'))
          else if (name === 'NotFoundError' || name === 'NotReadableError') finish(() => handlers.onError('no-mic'))
          else failure()
        }
      })()
    },
    stop: () => session?.stop(),
    abort: () => session?.abort(),
  }
}
