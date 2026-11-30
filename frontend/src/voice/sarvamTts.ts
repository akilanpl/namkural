import type { TtsProvider } from './types'

export function sarvamTts(browser: TtsProvider, onFailure: (code?: string) => void, onSuccess?: () => void): TtsProvider {
  let abort: AbortController | undefined
  let audio: HTMLAudioElement | undefined
  let url: string | undefined

  function release() {
    audio?.pause()
    if (url) URL.revokeObjectURL(url)
    audio = undefined
    url = undefined
  }

  function stop() {
    abort?.abort()
    release()
    browser.stop()
  }

  return {
    id: 'sarvam-tts',
    isSupported: () => typeof Audio !== 'undefined',
    hasVoice: () => true,
    stop,
    speak(lines, lang, handlers) {
      stop()
      const controller = new AbortController()
      abort = controller
      const signal = controller.signal
      async function fetchLine(text: string): Promise<{ blob?: Blob; code?: string }> {
        try {
          const response = await fetch('/api/tts', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text, language: lang }),
            signal: AbortSignal.any([signal, AbortSignal.timeout(40_000)]),
          })
          if (response.ok) return { blob: await response.blob() }
          return { code: (await response.json()).error?.code }
        } catch { return {} }
      }

      void (async () => {
        let pending = lines.length ? fetchLine(lines[0]) : undefined
        for (const [index, text] of lines.entries()) {
          const result = await pending
          if (signal.aborted) return
          pending = index + 1 < lines.length ? fetchLine(lines[index + 1]) : undefined
          let played = false
          if (result?.blob) {
            try {
              url = URL.createObjectURL(result.blob)
              audio = new Audio(url)
              played = await new Promise<boolean>(resolve => {
                const player = audio!
                let timer: ReturnType<typeof setTimeout>
                let settled = false
                const abortPlayback = () => settle(false)
                const settle = (success: boolean) => {
                  if (settled) return
                  settled = true
                  clearTimeout(timer)
                  signal.removeEventListener('abort', abortPlayback)
                  player.onended = player.onerror = player.onplaying = null
                  resolve(success)
                }
                player.onended = () => settle(true)
                player.onerror = () => settle(false)
                player.onplaying = () => { if (!signal.aborted) handlers.onLine?.(index) }
                signal.addEventListener('abort', abortPlayback, { once: true })
                timer = setTimeout(() => settle(false), 30_000)
                try { void player.play().catch(() => settle(false)) } catch { settle(false) }
              })
            } catch { /* Play the local version for this line. */ }
            if (signal.aborted) return
            release()
          }
          if (played) onSuccess?.()
          if (!played) {
            onFailure(result?.code)
            await new Promise<void>(resolve => {
              const settle = () => { signal.removeEventListener('abort', settle); resolve() }
              signal.addEventListener('abort', settle, { once: true })
              browser.speak([text], lang, { onLine: () => handlers.onLine?.(index), onDone: settle })
            })
          }
          if (signal.aborted) return
        }
        if (!signal.aborted) handlers.onDone()
      })()
    },
  }
}
