export const SPEECH_START_RMS = 0.02
export const END_RMS = 0.012
export const NO_SPEECH_TIMEOUT_MS = 6000
export const MIN_SPEECH_MS = 400
export const HARD_STOP_MS = 25000
export const SPEECH_START_MS = 150
export const END_QUIET_MS = 1500

type Event = 'speechStarted' | 'endpoint' | 'noSpeech' | 'hardStop'
interface Vad {
  start: number | null
  loud: number | null
  speech: number | null
  quiet: number | null
  done: boolean
}

export const initialVad: Vad = { start: null, loud: null, speech: null, quiet: null, done: false }

export function detect(state: Vad, { tMs, rms }: { tMs: number; rms: number }): { state: Vad; event?: Event } {
  if (state.done) return { state }
  const next = { ...state, start: state.start ?? tMs }
  const elapsed = tMs - next.start
  if (elapsed >= HARD_STOP_MS) return { state: { ...next, done: true }, event: 'hardStop' }
  if (next.speech === null) {
    if (elapsed >= NO_SPEECH_TIMEOUT_MS) return { state: { ...next, done: true }, event: 'noSpeech' }
    next.loud = rms >= SPEECH_START_RMS ? next.loud ?? tMs : null
    if (next.loud !== null && tMs - next.loud >= SPEECH_START_MS) {
      next.speech = next.loud
      return { state: next, event: 'speechStarted' }
    }
  } else {
    next.quiet = rms < END_RMS ? next.quiet ?? tMs : null
    if (next.quiet !== null && tMs - next.quiet >= END_QUIET_MS) {
      if (next.quiet - next.speech >= MIN_SPEECH_MS) return { state: { ...next, done: true }, event: 'endpoint' }
      return detect({ ...initialVad, start: next.start }, { tMs, rms })
    }
  }
  return { state: next }
}
