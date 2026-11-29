import { api, ApiError } from '../api/client'
import type { FollowupItem, Health, Lang } from '../api/types'
import { beep, primeBeep } from '../voice/beep'
import { browserStt } from '../voice/browserStt'
import { browserTts } from '../voice/browserTts'
import type { SttProvider, TtsProvider } from '../voice/types'
import { initialState, reduce } from './reducer'
import type { Effect, Event, State } from './types'

export interface Snapshot {
  state: State
  health: Health | null
  followups: FollowupItem[] | null
  listening: boolean
  level: number | null
  line: number | null
}

function loadLang(): Lang {
  try {
    const lang = localStorage.getItem('namkural.lang')
    if (lang === 'hi' || lang === 'en') return lang
  } catch { /* Storage may be disabled. */ }
  return 'ta'
}

function key(): string {
  return globalThis.crypto?.randomUUID?.().replace(/-/g, '') ??
    Array.from({ length: 4 }, () => Math.floor(Math.random() * 2 ** 32).toString(16).padStart(8, '0')).join('')
}

export function createController(stt: SttProvider = browserStt(), tts: TtsProvider = browserTts()) {
  let snapshot: Snapshot = { state: initialState(loadLang()), health: null, followups: null,
    listening: false, level: null, line: null }
  const listeners = new Set<() => void>()
  let gap: ReturnType<typeof setTimeout>
  let startRecognition: ReturnType<typeof setTimeout> | undefined
  let interpretation = 0
  let started = false

  function update(patch: Partial<Snapshot>) {
    snapshot = { ...snapshot, ...patch }
    listeners.forEach(listener => listener())
  }

  function stopAudio() {
    clearTimeout(gap)
    clearTimeout(startRecognition)
    startRecognition = undefined
    stt.abort()
    tts.stop()
    update({ listening: false, level: null, line: null })
  }

  function dispatch(event: Event) {
    const before = snapshot.state
    const transition = reduce(before, event)
    update({ state: transition.state })
    if (before.lang !== transition.state.lang) {
      try { localStorage.setItem('namkural.lang', transition.state.lang) } catch { /* Optional persistence. */ }
    }
    // Any replacement prompt or save invalidates an outstanding interpretation.
    if (transition.effects.some(effect => effect.type === 'stopAudio')) interpretation += 1
    transition.effects.forEach(run)
  }

  function refreshFollowups() {
    void api.followups().then(followups => update({ followups })).catch(() => {})
  }

  function run(effect: Effect) {
    switch (effect.type) {
      case 'stopAudio': stopAudio(); break
      case 'stopListening':
        if (startRecognition !== undefined) {
          clearTimeout(startRecognition)
          startRecognition = undefined
          update({ listening: false, level: null })
          dispatch({ type: 'SILENCE' })
        } else stt.stop()
        break
      case 'key': dispatch({ type: 'KEY', uuid: key() }); break
      case 'listen': {
        if (!stt.isSupported()) return dispatch({ type: 'STT_ERROR', code: 'unsupported' })
        stopAudio()
        update({ listening: true })
        beep()
        const terminal = (event: Event) => {
          update({ listening: false, level: null })
          dispatch(event)
        }
        startRecognition = setTimeout(() => {
          startRecognition = undefined
          stt.start({ lang: snapshot.state.lang, maxMs: 25_000 }, {
            onInterim: text => dispatch({ type: 'INTERIM', text }),
            onFinal: final => terminal({ type: 'TRANSCRIPT_FINAL', ...final }),
            onSilence: () => terminal({ type: 'SILENCE' }),
            onError: code => terminal({ type: 'STT_ERROR', code }),
            onLevel: level => update({ level }),
          })
        }, 140)
        break
      }
      case 'speak': {
        stopAudio()
        const lang = snapshot.state.lang
        tts.speak(effect.lines, lang, {
          onLine: line => update({ line }),
          onDone: () => {
            update({ line: null })
            if (!tts.hasVoice(lang) && !snapshot.state.notice) dispatch({ type: 'NOTICE', notice: 'noVoice' })
            gap = setTimeout(() => dispatch({ type: 'TTS_DONE' }), 300)
          },
        })
        break
      }
      case 'interpret': {
        const request = ++interpretation
        void api.interpret(effect.transcript, effect.language, effect.context).then(response => {
          if (request === interpretation) dispatch({ type: 'INTERPRETED', response })
        }).catch(() => {
          if (request === interpretation) dispatch({ type: 'INTERPRET_FAILED' })
        })
        break
      }
      case 'save':
        void api.save(effect.payload).then(response => {
          dispatch({ type: 'SAVED', response })
          refreshFollowups()
        }).catch(error => dispatch({
          type: 'SAVE_FAILED', status: error instanceof ApiError ? error.status : 0,
          body: error instanceof ApiError ? error.body : {},
        }))
        break
    }
  }

  return {
    dispatch,
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    start() {
      if (started) return
      started = true
      if (!stt.isSupported()) dispatch({ type: 'NOTICE', notice: 'unsupported' })
      void api.health().then(health => {
        update({ health })
        if (!snapshot.state.serverToday) dispatch({ type: 'SERVER_TODAY', today: health.now.slice(0, 10) })
      }).catch(() => dispatch({ type: 'NOTICE', notice: 'network' }))
      void api.beneficiaries().then(beneficiaries => dispatch({ type: 'BENEFICIARIES_LOADED', beneficiaries }))
        .catch(() => dispatch({ type: 'NOTICE', notice: 'network' }))
      refreshFollowups()
    },
    mic() {
      primeBeep()
      dispatch({ type: snapshot.listening ? 'STOP_LISTENING' : 'MIC_TAP' })
    },
    stopAudio,
  }
}

export type Controller = ReturnType<typeof createController>
