import { careApi } from '../api/care'
import type { CareDraft } from '../api/care'
import { careStrings, careSummary } from '../i18n/care'
import { api, ApiError } from '../api/client'
import type { SaveResult, FollowupItem, Health, Lang } from '../api/types'
import { beep, primeBeep } from '../voice/beep'
import { browserStt } from '../voice/browserStt'
import { browserTts } from '../voice/browserTts'
import { chooseProviders, isCloudLimit } from '../voice/providerSelector'
import type { Preference } from '../voice/providerSelector'
import { AUTO_STOP_SILENCE_MS } from '../voice/vad'
import { MAX_RECORDING_MS } from '../voice/recordingLimits'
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
  speaking: boolean
  extracting: boolean
  recording: { elapsedMs: number; speech: boolean; signal?: 'weak' | 'clipped' } | null
  silenceMs: number
  level: number | null
  line: number | null
  preference: Preference
  providers: ReturnType<typeof chooseProviders>
  engine: 'rules' | 'rules+groq' | null
  groqFallback: boolean
  care: CareDraft | null
  voiceFallback?: boolean
  careBusy: boolean
  careResult: 'saved' | 'alreadyLinked' | 'error' | 'insufficient' | null
}

export function canChangeVoiceEngine(snapshot: Snapshot): boolean {
  return !snapshot.listening && !snapshot.processingAudio && !snapshot.extracting && !snapshot.speaking
    && !snapshot.careBusy && snapshot.state.phase !== 'interpreting' && snapshot.state.phase !== 'saving'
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

export function createController(stt: SttProvider = browserStt(), tts: TtsProvider = browserTts(), completeTurns = false) {
  let preference: Preference = 'cloud'
  try {
    if (localStorage.getItem('namkural.engine') === 'builtin') preference = 'builtin'
  } catch { /* Optional persistence. */ }
  const remoteStt = sarvamStt(completeTurns)
  const remoteTts = sarvamTts(tts, code => reportVoiceFailure('tts', code), () => {
    update({ voiceFallback: false })
    refreshVoiceHealth()
  })
  let activeStt = stt
  let microphoneStarted = false

  function select(health: Health | null) {
    return chooseProviders({ health, preference, cloudFailures: 0 })
  }

  let healthCheck = 0
  function refreshVoiceHealth() {
    const check = ++healthCheck
    void api.health().then(health => {
      if (check === healthCheck) update({ health, providers: select(health) })
    }).catch(() => {})
  }

  function reportVoiceFailure(kind: 'stt' | 'tts', code?: string) {
    const notice = code === 'authentication' ? 'cloudAuthentication'
      : code === 'request_rejected' || code === 'invalid_upload' ? 'cloudInput'
      : isCloudLimit(code) ? 'cloudRateLimited'
      : kind === 'tts' ? 'cloudFallback' : 'transcriptionFailed'
    if (kind === 'tts') update({ voiceFallback: true })
    if (code) refreshVoiceHealth()
    dispatch({ type: 'NOTICE', notice })
  }
  let snapshot: Snapshot = { state: { ...initialState(loadLang()), manualTurns: completeTurns }, health: null, followups: null,
    listening: false, processingAudio: false, speaking: false, extracting: false, recording: null, silenceMs: AUTO_STOP_SILENCE_MS, level: null, line: null, preference, providers: select(null), engine: null, groqFallback: false, care: null, careBusy: false, careResult: null }
  const listeners = new Set<() => void>()
  let gap: ReturnType<typeof setTimeout>
  let startRecognition: ReturnType<typeof setTimeout> | undefined
  let interpretation = 0
  let audioTurn = 0
  let extraction: AbortController | undefined
  let started = false
  let confirmationExpiry: ReturnType<typeof setTimeout> | undefined

  function update(patch: Partial<Snapshot>) {
    snapshot = { ...snapshot, ...patch }
    listeners.forEach(listener => listener())
  }

  function stopAudio() {
    audioTurn += 1
    interpretation += 1
    extraction?.abort()
    extraction = undefined
    clearTimeout(gap)
    clearTimeout(startRecognition)
    startRecognition = undefined
    activeStt.abort()
    remoteTts.stop()
    update({ listening: false, processingAudio: false, speaking: false, extracting: false, recording: null, level: null, line: null })
  }

  function dispatch(event: Event) {
    if (completeTurns && (snapshot.listening || snapshot.processingAudio || snapshot.speaking || snapshot.extracting) &&
        ['DEMO_UTTERANCE', 'CORRECT_TRANSCRIPT', 'TAP_YES', 'TAP_NO', 'TAP_CHOICE', 'MIC_TAP'].includes(event.type)) return
    const before = snapshot.state
    if (event.type === 'DISCARD_VISIT' && before.phase !== 'saving') {
      pendingCare = []
      linkedVisitFollowups = []
    }
    if ((event.type === 'MIC_TAP' || event.type === 'DEMO_UTTERANCE') && !before.asking &&
        (before.phase === 'idle' || before.phase === 'saved' || before.phase === 'error')) {
      update({ engine: null, groqFallback: false })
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
    transition.effects.forEach(effect => run(effect))
  }

  function refreshFollowups() {
    void api.followups().then(followups => update({ followups })).catch(() => {})
  }

  let pendingCare: CareDraft[] = []
  let linkedVisitFollowups: NonNullable<SaveResult['followup']>[] = []

  function advanceCare() {
    const next = pendingCare.shift()
    if (next) showCare(next)
  }

  function showCare(draft: CareDraft) {
    update({ care: draft, careResult: null })
    const lang = snapshot.state.lang
    const t = careStrings[lang]
    const line = draft.field === 'task' && !draft.choices.length ? t.noTask
      : draft.field ? t[draft.field] : careSummary(draft, lang)
    run({ type: 'speak', lines: [line], afterSpeak: 'none' })
  }

  async function careAnswer(answer: { text?: string; choice?: number; approved?: boolean }) {
    const draft = snapshot.care
    if (!draft || snapshot.careBusy || snapshot.speaking) return
    const yes = /^(yes|ஆமாம்|ஆம்|हाँ|haan)[.!।\s]*$/iu
    const no = /^(no|cancel|இல்லை|ரத்து|नहीं)[.!।\s]*$/iu
    const text = answer.text?.trim() ?? ''
    if (no.test(text)) {
      update({ care: null, careResult: null })
      advanceCare()
      return
    }
    update({ careBusy: true, careResult: null })
    try {
      if (draft.field) {
        showCare(await careApi.resolve(draft, answer))
      } else if (answer.approved || yes.test(text)) {
        const action = draft.action
        const alreadyLinked = action.kind === 'followup_create' && linkedVisitFollowups.some(row =>
          row.beneficiary_id === action.beneficiary_id && row.due_date === action.due &&
          (!action.place || row.place === action.place))
        if (!alreadyLinked) await careApi.save(action)
        update({ care: null, careResult: alreadyLinked ? 'alreadyLinked' : 'saved' })
        refreshFollowups()
        advanceCare()
      } else {
        showCare(draft)
      }
    } catch (error) {
      update({ careResult: error instanceof Error && error.message === 'insufficient_stock' ? 'insufficient' : 'error' })
    } finally {
      update({ careBusy: false })
    }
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
        const remote = !forceBuiltin && (completeTurns
          ? snapshot.preference === 'cloud' && Boolean(snapshot.health?.keys.sarvam)
          : snapshot.providers.stt === 'sarvam')
        const provider = remote ? remoteStt : stt
        if (!provider.isSupported()) {
          if (!remote || completeTurns) return dispatch({ type: 'STT_ERROR', code: 'unsupported' })
          reportVoiceFailure("stt")
          return run(effect, true)
        }
        activeStt = provider
        update({ listening: true })
        beep()
        const current = audioTurn
        const terminal = (event: Event) => {
          if (current !== audioTurn) return
          audioTurn += 1
          update({ listening: false, processingAudio: false, recording: null, level: null })
          dispatch(event)
        }
        startRecognition = setTimeout(() => {
          startRecognition = undefined
          provider.start({ lang: snapshot.state.lang, maxMs: completeTurns && remote ? MAX_RECORDING_MS : 25_000, silenceMs: snapshot.silenceMs }, {
            onInterim: text => { if (current === audioTurn && !completeTurns) dispatch({ type: 'INTERIM', text }) },
            onFinal: final => {
              if (current !== audioTurn) return
              terminal({ type: 'TRANSCRIPT_FINAL', ...final })
              if (remote) refreshVoiceHealth()
            },
            onSilence: () => terminal(completeTurns ? { type: 'STT_ERROR', code: 'silent' } : { type: 'SILENCE' }),
            onProcessing: () => {
              if (current === audioTurn) update({ listening: false, processingAudio: true, recording: null, level: null })
            },
            onRecording: (elapsedMs, speech, signal) => {
              if (current === audioTurn) update({ recording: { elapsedMs, speech, signal } })
            },
            onError: (code, detail) => {
              if (current !== audioTurn) return
              if (!completeTurns && remote && code === 'cloud') {
                reportVoiceFailure("stt", detail)
                run(effect, true)
              } else {
                terminal({ type: 'STT_ERROR', code })
                if (remote && code === 'cloud') reportVoiceFailure('stt', detail)
              }
            },
            onLevel: level => { if (current === audioTurn) update({ level }) },
          })
        }, 140)
        break
      }
      case 'speak': {
        stopAudio()
        const lang = snapshot.state.lang
        const remote = snapshot.providers.tts === 'sarvam'
        const provider = remote ? remoteTts : tts
        const current = audioTurn
        const lines = lang === 'ta' && completeTurns
          ? effect.lines.map(line => line.replaceAll('PHC', 'பி.எச்.சி.').replaceAll('follow-up', 'தொடர் வருகை'))
          : effect.lines
        update({ speaking: true })
        provider.speak(lines, lang, {
          onLine: line => { if (current === audioTurn) update({ line }) },
          onDone: () => {
            if (current !== audioTurn) return
            update({ line: null, speaking: false })
            if (!provider.hasVoice(lang) && !snapshot.state.notice) dispatch({ type: 'NOTICE', notice: 'noVoice' })
            if (snapshot.state.phase === 'saved' && !snapshot.care) advanceCare()
            if (microphoneStarted && !completeTurns) gap = setTimeout(() => dispatch({ type: 'TTS_DONE' }), 300)
          },
        })
        break
      }
      case 'interpret': {
        if (completeTurns && snapshot.care && !effect.context) {
          dispatch({ type: 'CANCEL_AUDIO' })
          void careAnswer({ text: effect.transcript })
          break
        }
        const request = ++interpretation
        if (completeTurns) {
          extraction = new AbortController()
          update({ extracting: true })
        }
        const args = [effect.transcript, effect.language, effect.context,
          completeTurns || undefined, extraction?.signal] as const
        const corrected = !effect.context && snapshot.state.correctedTranscript === effect.transcript
        const pending = corrected ? api.interpret(...args, true) : api.interpret(...args)
        void pending.then(response => {
          if (request === interpretation && !extraction?.signal.aborted) {
            extraction = undefined
            update({ extracting: false })
            if (!effect.context && completeTurns && (!corrected || response.care_queue)) {
              pendingCare = response.care_queue?.slice() ?? []
              linkedVisitFollowups = []
            }
            if (response.care && completeTurns) {
              dispatch({ type: 'CANCEL_AUDIO' })
              showCare(pendingCare.shift() ?? response.care)
              return
            }
            if (!effect.context) update({ engine: response.engine, groqFallback:
              snapshot.providers.llmLabel === 'groq' && Boolean(response.llm?.fallback_reason) && !response.llm?.used })
            dispatch({ type: 'INTERPRETED', response })
          }
        }).catch(() => {
          if (request === interpretation && !extraction?.signal.aborted) {
            extraction = undefined
            update({ extracting: false })
            dispatch({ type: 'INTERPRET_FAILED' })
          }
        })
        break
      }
      case 'save':
        void api.save(effect.payload).then(response => {
          if (response.followup && pendingCare.length) linkedVisitFollowups.push(response.followup)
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
    setSilenceMs(value: number) {
      if (Number.isFinite(value) && value >= 5000 && value <= 10_000) update({ silenceMs: value })
    },
    setPreference(value: Preference) {
      if (!canChangeVoiceEngine(snapshot)) return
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
        if (!completeTurns && providers.stt === 'browser' && !stt.isSupported()) dispatch({ type: 'NOTICE', notice: 'unsupported' })
        if (!snapshot.state.serverToday) dispatch({ type: 'SERVER_TODAY', today: health.now.slice(0, 10) })
      }).catch(() => dispatch({ type: 'NOTICE', notice: 'network' }))
      void api.beneficiaries().then(beneficiaries => dispatch({ type: 'BENEFICIARIES_LOADED', beneficiaries }))
        .catch(() => dispatch({ type: 'NOTICE', notice: 'network' }))
      refreshFollowups()
    },
    finish() {
      if (!snapshot.listening) return
      dispatch({ type: 'STOP_LISTENING' })
    },
    cancel() {
      if (!snapshot.listening && !snapshot.processingAudio) return
      microphoneStarted = false
      dispatch({ type: 'CANCEL_AUDIO' })
    },
    careAnswer,
    refreshFollowups,
    changeCareBeneficiary() {
      const draft = snapshot.care
      if (!draft?.action.beneficiary_id || snapshot.careBusy || snapshot.speaking) return
      showCare({ ...draft, field: 'beneficiary', choices: [], subject: undefined, previous_due: undefined,
        action: { ...draft.action, id: null, beneficiary_id: null } })
    },
    clearCare() {
      if (snapshot.careBusy) return
      stopAudio()
      update({ care: null, careResult: null })
      advanceCare()
    },
    mic() {
      if (snapshot.careBusy) return
      if (completeTurns) {
        if (snapshot.listening || snapshot.processingAudio || snapshot.speaking || snapshot.extracting) return
        if (snapshot.preference === 'cloud' && !snapshot.health?.keys.sarvam) {
          dispatch({ type: 'NOTICE', notice: 'voiceUnavailable' })
          return
        }
      }
      if (snapshot.listening || snapshot.processingAudio) {
        microphoneStarted = false
        dispatch({ type: 'CANCEL_AUDIO' })
      } else {
        primeBeep()
        microphoneStarted = true
        dispatch({ type: 'MIC_TAP' })
      }
    },
    stopAudio,
  }
}

export function createVoiceCoreController() {
  return createController(undefined, undefined, true)
}

export type Controller = ReturnType<typeof createController>
