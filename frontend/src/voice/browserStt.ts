import { isSttSupported, recognitionConstructor } from './support'
import { locale } from './types'
import type { Recognition, SttError, SttProvider } from './types'

function meter(onLevel: (level: number) => void): () => void {
  let closed = false
  let stream: MediaStream | undefined
  let audio: AudioContext | undefined
  let frame = 0
  const cleanup = () => {
    closed = true
    cancelAnimationFrame(frame)
    stream?.getTracks().forEach(track => track.stop())
    void audio?.close().catch(() => {})
  }
  void (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      if (closed) {
        stream.getTracks().forEach(track => track.stop())
        return
      }
      audio = new AudioContext()
      const analyser = audio.createAnalyser()
      analyser.fftSize = 256
      audio.createMediaStreamSource(stream).connect(analyser)
      const levels = new Uint8Array(analyser.fftSize)
      const sample = () => {
        if (closed) return
        analyser.getByteTimeDomainData(levels)
        const mean = levels.reduce((sum, level) => sum + ((level - 128) / 128) ** 2, 0) / levels.length
        onLevel(Math.min(1, Math.sqrt(mean) * 3))
        frame = requestAnimationFrame(sample)
      }
      sample()
    } catch {
      cleanup()
    }
  })()
  return cleanup
}

export function browserStt(): SttProvider {
  let active: { stop(): void; abort(): void } | undefined
  return {
    id: 'browser-stt', isSupported: isSttSupported,
    start({ lang, maxMs }, handlers) {
      active?.abort()
      const Constructor = recognitionConstructor()
      if (!Constructor) return handlers.onError('unsupported')
      let recognition: Recognition
      try { recognition = new Constructor() }
      catch { return handlers.onError('other') }
      recognition.lang = locale[lang]
      recognition.continuous = false
      recognition.interimResults = true
      recognition.maxAlternatives = 1
      let interim = ''
      let finished = false
      let hard: ReturnType<typeof setTimeout>
      let quiet: ReturnType<typeof setTimeout>
      let settle: ReturnType<typeof setTimeout>
      let stopMeter: (() => void) | undefined
      function finish(callback?: () => void) {
        if (finished) return
        finished = true
        active = undefined
        clearTimeout(hard)
        clearTimeout(quiet)
        clearTimeout(settle)
        stopMeter?.()
        callback?.()
      }
      const onEnd = () => finish(() => interim.trim()
        ? handlers.onFinal({ text: interim, confidence: null }) : handlers.onSilence())
      const stop = () => {
        if (finished) return
        try { recognition.stop() } catch { onEnd() }
        if (!finished) {
          clearTimeout(settle)
          settle = setTimeout(() => {
            try { recognition.abort() } catch { /* Already closed. */ }
            onEnd()
          }, 500)
        }
      }
      const resetQuiet = () => {
        clearTimeout(quiet)
        quiet = setTimeout(stop, 2500)
      }
      active = { stop, abort: () => {
        finish()
        try { recognition.abort() } catch { /* Already closed. */ }
      } }
      recognition.onspeechstart = resetQuiet
      recognition.onresult = event => {
        if (finished) return
        resetQuiet()
        const entry = event.results[event.resultIndex]
        const alternative = entry?.[0]
        if (!alternative) return
        if (entry.isFinal) {
          finish(() => {
            try { recognition.stop() } catch { /* Already closed. */ }
            handlers.onFinal({ text: alternative.transcript, confidence: alternative.confidence || null })
          })
        } else {
          interim = alternative.transcript
          handlers.onInterim(interim)
        }
      }
      recognition.onend = onEnd
      recognition.onerror = ({ error }) => {
        // Local abort settles first. An external abort must still notify the UI.
        if (error === 'aborted') return finish(() => handlers.onError('other'))
        if (error === 'no-speech') return finish(handlers.onSilence)
        const codes: Record<string, SttError> = {
          'not-allowed': 'denied', 'service-not-allowed': 'denied', 'audio-capture': 'no-mic', network: 'network',
        }
        finish(() => handlers.onError(codes[error] ?? 'other'))
      }
      hard = setTimeout(stop, maxMs)
      try {
        recognition.start()
        if (handlers.onLevel) stopMeter = meter(handlers.onLevel)
      } catch {
        finish(() => handlers.onError('other'))
      }
    },
    stop: () => active?.stop(),
    abort: () => active?.abort(),
  }
}
