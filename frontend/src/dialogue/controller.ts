import { api, ApiError } from '../api/client'
import type { FollowupItem, Health, Lang } from '../api/types'
import { beep, primeBeep } from '../voice/beep'
import { browserStt } from '../voice/browserStt'
import { browserTts } from '../voice/browserTts'
import { chooseProviders, isCloudLimit } from '../voice/providerSelector'
import type { Preference } from '../voice/providerSelector'
import { sarvamStt } from '../voice/sarvamStt'
import { sarvamTts } from '../voice/sarvamTts'
import type { SttProvider, TtsProvider } from '../voice/types'
import { initialState, reduce } from './reducer'
import type { Effect, Event, State } from './types'

export interface Snapshot {
  state: State
  health: Health | null
  followups: FollowupItem[] | null
  listening: boolean
  processingAudio: boolean
  level: number | null
  line: number | null
  preference: Preference
  providers: ReturnType<typeof chooseProviders>
  engine: 'rules' | 'rules+groq' | null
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
  let preference: Preference = 'cloud'
  try {
    if (localStorage.getItem('namkural.engine') === 'builtin') preference = 'builtin'
  } catch { /* Optional persistence. */ }
  let cloudFailures = 0
  let lastFailure: string | undefined
  const remoteStt = sarvamStt()
  const remoteTts = sarvamTts(tts, recordCloudFailure)
  let activeStt = stt
  let microphoneStarted = false

  function select(health: Health | null) {
    return chooseProviders({ health, preference, cloudFailures, lastFailure })
  }

  function recordCloudFailure(code?: string) {
    cloudFailures += 1
    lastFailure = code
    update({ providers: select(snapshot.health) })
    dispatch({ type: 'NOTICE', notice: isCloudLimit(code) ? 'cloudLimit' : 'cloudFallback' })
  }

  function recordCloudSuccess() {
    if (cloudFailures === 1) {
      cloudFailures = 0
      lastFailure = undefined
      update({ providers: select(snapshot.health) })
    }
  }
  let snapshot: Snapshot = { state: initialState(loadLang()), health: null, followups: null,
    listening: false, processingAudio: false, level: null, line: null, preference, providers: select(null), engine: null }
  const listeners = new Set<() => void>()
  let gap: ReturnType<typeof setTimeout>
  let startRecognition: ReturnType<typeof setTimeout> | undefined
  let interpretation = 0
  let started = false
  let confirmationExpiry: ReturnType<typeof setTimeout> | undefined

  function update(patch: Partial<Snapshot>) {
    snapshot = { ...snapshot, ...patch }
    listeners.forEach(listener => listener())
  }

  function stopAudio() {
    clearTimeout(gap)
    clearTimeout(startRecognition)
    startRecognition = undefined
    activeStt.abort()
    remoteTts.stop()
    update({ listening: false, processingAudio: false, level: null, line: null })
  }

  function dispatch(event: Event) {
    const before = snapshot.state
    if ((event.type === 'MIC_TAP' || event.type === 'DEMO_UTTERANCE') && !before.asking &&
        (before.phase === 'idle' || before.phase === 'saved' || before.phase === 'error')) {
      update({ engine: null })
    }
    const transition = reduce(before, event)
    if (transition.state.phase === 'idle' || transition.state.phase === 'saved') microphoneStarted = false
    update({ state: transition.state })
    if (before.confirmationToken !== transition.state.confirmationToken) {
      clearTimeout(confirmationExpiry)
      if (transition.state.confirmationToken) {
        confirmationExpiry = setTimeout(() => dispatch({ type: 'CONFIRMATION_EXPIRED' }), 600_000)
      }
    }
    if (before.lang !== transition.state.lang) {
      try { localStorage.setItem('namkural.lang', transition.state.lang) } catch { /* Optional persistence. */ }
    }
    // Any replacement prompt or save invalidates an outstanding interpretation.
    if (transition.effects.some(effect => effect.type === 'stopAudio')) interpretation += 1
    transition.effects.forEach(effect => run(effect))
  }

  function refreshFollowups() {
    void api.followups().then(followups => update({ followups })).catch(() => {})
  }

  function run(effect: Effect, forceBuiltin = false) {
    switch (effect.type) {
      case 'stopAudio': stopAudio(); break
      case 'stopListening':
        if (startRecognition !== undefined) {
          clearTimeout(startRecognition)
          startRecognition = undefined
          update({ listening: false, level: null })
          dispatch({ type: 'SILENCE' })
        } else activeStt.stop()
        break
      case 'key': dispatch({ type: 'KEY', uuid: key() }); break
      case 'listen': {
        stopAudio()
        const remote = !forceBuiltin && snapshot.providers.stt === 'sarvam'
        const provider = remote ? remoteStt : stt
        if (!provider.isSupported()) {
          if (!remote) return dispatch({ type: 'STT_ERROR', code: 'unsupported' })
          recordCloudFailure()
          return run(effect, true)
        }
        activeStt = provider
        update({ listening: true })
        beep()
        const terminal = (event: Event) => {
          update({ listening: false, processingAudio: false, level: null })
          dispatch(event)
        }
        startRecognition = setTimeout(() => {
          startRecognition = undefined
          provider.start({ lang: snapshot.state.lang, maxMs: 25_000 }, {
            onInterim: text => dispatch({ type: 'INTERIM', text }),
            onFinal: final => {
              if (remote) recordCloudSuccess()
              terminal({ type: 'TRANSCRIPT_FINAL', ...final })
            },
            onSilence: () => terminal({ type: 'SILENCE' }),
            onProcessing: () => update({ listening: false, processingAudio: true, level: null }),
            onError: (code, detail) => {
              if (remote && code === 'cloud') {
                recordCloudFailure(detail)
                run(effect, true)
              } else terminal({ type: 'STT_ERROR', code })
            },
            onLevel: level => update({ level }),
          })
        }, 140)
        break
      }
      case 'speak': {
        stopAudio()
        const lang = snapshot.state.lang
        const remote = snapshot.providers.tts === 'sarvam'
        const provider = remote ? remoteTts : tts
        const failuresBefore = cloudFailures
        provider.speak(effect.lines, lang, {
          onLine: line => update({ line }),
          onDone: () => {
            update({ line: null })
            if (remote && failuresBefore === cloudFailures) recordCloudSuccess()
            if (!provider.hasVoice(lang) && !snapshot.state.notice) dispatch({ type: 'NOTICE', notice: 'noVoice' })
            if (microphoneStarted) gap = setTimeout(() => dispatch({ type: 'TTS_DONE' }), 300)
          },
        })
        break
      }
      case 'interpret': {
        const request = ++interpretation
        void api.interpret(effect.transcript, effect.language, effect.context).then(response => {
          if (request === interpretation) {
            if (!effect.context) update({ engine: response.engine })
            dispatch({ type: 'INTERPRETED', response })
          }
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
    setPreference(value: Preference) {
      preference = value
      try { localStorage.setItem('namkural.engine', value) } catch { /* Optional persistence. */ }
      update({ preference, providers: select(snapshot.health) })
    },
    start() {
      if (started) return
      started = true
      void api.health().then(health => {
        const providers = select(health)
        update({ health, providers })
        if (providers.stt === 'browser' && !stt.isSupported()) dispatch({ type: 'NOTICE', notice: 'unsupported' })
        if (!snapshot.state.serverToday) dispatch({ type: 'SERVER_TODAY', today: health.now.slice(0, 10) })
      }).catch(() => dispatch({ type: 'NOTICE', notice: 'network' }))
      void api.beneficiaries().then(beneficiaries => dispatch({ type: 'BENEFICIARIES_LOADED', beneficiaries }))
        .catch(() => dispatch({ type: 'NOTICE', notice: 'network' }))
      refreshFollowups()
    },
    mic() {
      primeBeep()
      if (snapshot.processingAudio) {
        microphoneStarted = false
        dispatch({ type: 'CANCEL_AUDIO' })
      } else {
        microphoneStarted = true
        dispatch({ type: snapshot.listening ? 'STOP_LISTENING' : 'MIC_TAP' })
      }
    },
    stopAudio,
  }
}

export type Controller = ReturnType<typeof createController>
