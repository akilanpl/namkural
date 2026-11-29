import { isSttSupported, recognitionConstructor } from './support'
import { locale } from './types'
import type { Recognition, SttError, SttProvider } from './types'

export function browserStt(): SttProvider {
  let active: { stop(): void; abort(): void } | undefined
  return {
    id: 'browser-stt', isSupported: isSttSupported,
    start({ lang, maxMs }, handlers) {
      if (active) return
      const Constructor = recognitionConstructor()
      if (!Constructor) return handlers.onError('unsupported')
      let recognition: Recognition
      try { recognition = new Constructor() }
      catch { return handlers.onError('other') }
      recognition.lang = locale[lang]
      recognition.continuous = false
      recognition.interimResults = true
      recognition.maxAlternatives = 1
      let finished = false
      let hard: ReturnType<typeof setTimeout>
      let quiet: ReturnType<typeof setTimeout>
      let settle: ReturnType<typeof setTimeout>
      function finish(callback?: () => void) {
        if (finished) return
        finished = true
        active = undefined
        clearTimeout(hard)
        clearTimeout(quiet)
        clearTimeout(settle)
        callback?.()
      }
      const onEnd = () => finish(handlers.onSilence)
      const stop = () => {
        if (finished) return
        try { recognition.stop() } catch { onEnd() }
        if (!finished) {
          clearTimeout(settle)
          settle = setTimeout(() => {
            onEnd()
            try { recognition.abort() } catch { /* Already closed. */ }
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
          handlers.onInterim(alternative.transcript)
        }
      }
      recognition.onend = onEnd
      recognition.onerror = ({ error }) => {
        // Local abort settles first. An external abort must still notify the UI.
        if (error === 'aborted') return finish(() => handlers.onError('other'))
        if (error === 'no-speech') return finish(handlers.onSilence)
        const codes: Record<string, SttError> = {
          'not-allowed': 'denied', 'service-not-allowed': 'service-blocked', 'audio-capture': 'no-mic', network: 'network',
        }
        finish(() => handlers.onError(codes[error] ?? 'other'))
      }
      hard = setTimeout(stop, maxMs)
      try {
        recognition.start()
      } catch {
        finish(() => handlers.onError('other'))
      }
    },
    stop: () => active?.stop(),
    abort: () => active?.abort(),
  }
}
