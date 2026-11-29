import type { Lang } from '../api/types'
import { isTtsSupported } from './support'
import { locale } from './types'
import type { TtsProvider } from './types'

export function browserTts(): TtsProvider {
  const synthesis = isTtsSupported() ? globalThis.speechSynthesis : undefined
  let generation = 0
  let timeout: ReturnType<typeof setTimeout>
  let playbackTimeout: ReturnType<typeof setTimeout>
  const pick = (lang: Lang) => {
    const voices = synthesis?.getVoices() ?? []
    return voices.find(voice => voice.lang.toLowerCase() === locale[lang].toLowerCase()) ??
      voices.find(voice => voice.lang.toLowerCase().split(/[-_]/)[0] === lang)
  }
  let removeListener = () => {}
  function stop() {
    generation += 1
    clearTimeout(timeout)
    clearTimeout(playbackTimeout)
    removeListener()
    synthesis?.cancel()
  }
  return {
    id: 'browser-tts', isSupported: isTtsSupported, hasVoice: lang => Boolean(pick(lang)),
    speak(lines, lang, { onLine, onDone }) {
      stop()
      const current = generation
      function next(index: number, voice: SpeechSynthesisVoice) {
        if (current !== generation) return
        if (index === lines.length) return onDone()
        const utterance = new SpeechSynthesisUtterance(lines[index])
        utterance.lang = locale[lang]
        utterance.voice = voice
        utterance.rate = 0.9
        utterance.pitch = 1
        utterance.onstart = () => { if (current === generation) onLine?.(index) }
        let settled = false
        function settle(completed: boolean) {
          if (settled || current !== generation) return
          settled = true
          clearTimeout(playbackTimeout)
          if (completed) next(index + 1, voice)
          else { stop(); onDone() }
        }
        utterance.onend = () => settle(true)
        utterance.onerror = () => settle(false)
        // Recover when the browser's speech service never reports completion.
        playbackTimeout = setTimeout(() => settle(false), 30_000)
        try { synthesis?.speak(utterance) } catch { settle(false) }
      }
      const voice = pick(lang)
      if (voice) return next(0, voice)
      function voicesChanged() {
        const loaded = pick(lang)
        if (!loaded || current !== generation) return
        clearTimeout(timeout)
        removeListener()
        next(0, loaded)
      }
      removeListener = () => synthesis?.removeEventListener('voiceschanged', voicesChanged)
      synthesis?.addEventListener('voiceschanged', voicesChanged)
      timeout = setTimeout(() => {
        removeListener()
        if (current === generation) onDone()
      }, 1200)
    },
    stop,
  }
}
