import type { Lang } from '../api/types'

export const locale: Record<Lang, string> = { ta: 'ta-IN', hi: 'hi-IN', en: 'en-IN' }
export type SttError = 'silent' | 'denied' | 'service-blocked' | 'no-mic' | 'network' | 'unsupported' | 'other' | 'cloud'
export interface SttHandlers {
  onInterim(text: string): void
  onFinal(result: { text: string; confidence: number | null }): void
  onSilence(): void
  onProcessing?(): void
  onError(code: SttError, detail?: string): void
  onRecording?(elapsedMs: number, speech: boolean, signal?: 'weak' | 'clipped'): void
  onLevel?(level: number): void
}
export interface SttProvider {
  id: string
  isSupported(): boolean
  start(options: { lang: Lang; maxMs: number; silenceMs?: number }, handlers: SttHandlers): void
  stop(): void
  abort(): void
}
export interface TtsProvider {
  id: string
  isSupported(): boolean
  hasVoice(lang: Lang): boolean
  speak(lines: string[], lang: Lang, handlers: { onLine?(index: number): void; onDone(): void }): void
  stop(): void
}

export interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string; confidence?: number }> & { isFinal: boolean }> }) => void) | null
  onspeechstart: (() => void) | null
  onend: (() => void) | null
  onerror: ((event: { error: string }) => void) | null
  start(): void
  stop(): void
  abort(): void
}
