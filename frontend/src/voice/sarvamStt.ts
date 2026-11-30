import { detect, detectTurn, initialVad, initialTurnVad } from './vad'
import type { SttProvider } from './types'

export function sarvamStt(complete = false): SttProvider {
  let session: { stop(): void; abort(): void } | undefined
  return {
    id: 'sarvam-stt',
    isSupported: () => typeof MediaRecorder !== 'undefined' && typeof AudioContext !== 'undefined' &&
      typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia),
    start({ lang, maxMs, silenceMs }, handlers) {
      if (session) return
      if (!this.isSupported()) return handlers.onError('unsupported')
      const cancel = new AbortController()
      let stream: MediaStream | undefined
      let context: AudioContext | undefined
      let recorder: MediaRecorder | undefined
      let interval: ReturnType<typeof setInterval>
      let hard: ReturnType<typeof setTimeout>
      let finished = false
      const chunks: Blob[] = []
      let vad = initialVad
      let turnVad = initialTurnVad
      let discard = false
      let stopping = false
      let uploading = false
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
        chunks.length = 0
        callback()
      }
      const stop = () => {
        if (finished || stopping || uploading) return
        if (recorder?.state === 'recording') {
          stopping = true
          handlers.onProcessing?.()
          try { recorder.stop() } catch { return failure() }
          cleanup()
          // Some recording failures never dispatch the final stop event.
          if (!finished && stopping) hard = setTimeout(failure, 2_000)
        } else if (!recorder) finish(handlers.onSilence)
      }
      session = { stop, abort: () => {
        cancel.abort()
        finish(() => {
          if (recorder?.state === 'recording') {
            try { recorder.stop() } catch { /* Capture already ended. */ }
          }
        })
      } }
      function failure(code?: string) {
        finish(() => handlers.onError('cloud', code))
      }
      async function upload() {
        if (finished) return
        if (discard || !chunks.length) return finish(handlers.onSilence)
        stopping = false
        uploading = true
        clearTimeout(hard)
        const mime = recorder?.mimeType || chunks[0].type
        const audio = new Blob(chunks, { type: mime })
        chunks.length = 0
        const subtype = mime.split(/[\/;]/)[1] || 'webm'
        const form = new FormData()
        form.append('file', audio, 'visit.' + subtype)
        form.append('language', lang)
        try {
          const response = await fetch(complete ? '/api/stt?complete=true' : '/api/stt', {
            method: 'POST', body: form, signal: AbortSignal.any([cancel.signal, AbortSignal.timeout(complete ? 125_000 : 40_000)]),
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
      hard = setTimeout(() => finish(() => handlers.onError('no-mic')), Math.min(maxMs, 25_000))
      void (async () => {
        try {
          const supported = navigator.mediaDevices.getSupportedConstraints?.() ?? {}
          const audio: MediaTrackConstraints = {
            ...(supported.echoCancellation && { echoCancellation: true }),
            ...(supported.noiseSuppression && { noiseSuppression: true }),
            ...(supported.autoGainControl && { autoGainControl: true }),
            ...(supported.channelCount && { channelCount: 1 }),
          }
          stream = await navigator.mediaDevices.getUserMedia({ audio })
          if (finished) return cleanup()
          clearTimeout(hard)
          const settings = stream.getAudioTracks?.()[0]?.getSettings?.()
          context = new AudioContext()
          void context.resume().catch(() => {})
          const analyser = context.createAnalyser()
          analyser.fftSize = (settings?.sampleRate ?? context.sampleRate) >= 64_000 ? 2048 : 1024
          context.createMediaStreamSource(stream).connect(analyser)
          const preferred = 'audio/webm;codecs=opus'
          if (complete && !MediaRecorder.isTypeSupported(preferred)) {
            return finish(() => handlers.onError('unsupported'))
          }
          recorder = new MediaRecorder(stream, MediaRecorder.isTypeSupported(preferred) ? { mimeType: preferred, audioBitsPerSecond: 96_000 } : undefined)
          recorder.ondataavailable = ({ data }) => { if (data.size && !finished) chunks.push(data) }
          recorder.onerror = () => failure()
          recorder.onstop = () => {
            if (finished || uploading) return
            if (!stopping) return failure()
            cleanup()
            void upload()
          }
          recorder.start()
          const samples = new Float32Array(analyser.fftSize)
          const start = performance.now()
          handlers.onRecording?.(0, false)
          let signalPeak = 0
          let clippedFrames = 0
          interval = setInterval(() => {
            analyser.getFloatTimeDomainData(samples)
            const rms = Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length)
            handlers.onLevel?.(Math.min(1, rms * 5))
            const elapsed = performance.now() - start
            if (complete) {
              const result = detectTurn(turnVad, elapsed, rms, silenceMs)
              turnVad = result.state
              let peak = 0
              for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
              signalPeak = Math.max(signalPeak, rms)
              clippedFrames = peak >= 0.99 ? clippedFrames + 1 : Math.max(0, clippedFrames - 1)
              const signal = clippedFrames >= 4 ? 'clipped' : elapsed > 2500 && signalPeak < 0.003 ? 'weak' : undefined
              handlers.onRecording?.(elapsed, result.speech, signal)
              if (result.ended) stop()
              return
            }
            const result = detect(vad, { tMs: elapsed, rms })
            vad = result.state
            if (result.event === 'noSpeech') discard = true
            if (result.event === 'endpoint' || result.event === 'hardStop' || discard) stop()
          }, 50)
          hard = setTimeout(() => {
            if (complete && turnVad.lastSpeech === null) discard = true
            stop()
          }, maxMs)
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
