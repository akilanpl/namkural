import type { Asking, Draft, Field, Lang } from '../api/types'
import { confirmSentence, displayName, draftName, format } from '../i18n/format'
import { placeLabels, strings } from '../i18n/strings'
import { applyChoice, clearField, computeMissing, fields } from './missing'
import type { Effect, Event, State, Transition } from './types'

export function initialState(lang: Lang = 'ta'): State {
  return {
    lang, phase: 'idle', listenMode: null, queue: [], position: 0, total: 0, asking: null,
    failures: 0, chips: false, lines: [], interim: '', heard: '', idempotencyKey: null,
    results: [], beneficiaries: [], serverToday: '', notice: null, paused: false,
    afterSpeak: 'none', demoOpen: false,
  }
}

function result(state: State, ...effects: Effect[]): Transition {
  return { state, effects }
}

function speak(state: State, lines: string[], afterSpeak: 'listen' | 'none', ...before: Effect[]): Transition {
  return result({ ...state, lines, afterSpeak }, ...before, { type: 'speak', lines, afterSpeak })
}

function replaceDraft(state: State, draft: Draft): State {
  return { ...state, queue: [{ ...draft, missing: computeMissing(draft) }, ...state.queue.slice(1)] }
}

function question(state: State, field: Asking): string {
  const t = strings[state.lang]
  const draft = state.queue[0]
  const name = draftName(draft, state.lang, state.beneficiaries)
  switch (field) {
    case 'beneficiary': {
      const candidates = draft.ambiguous.beneficiary
      if (!candidates?.length) return t.askBeneficiary
      const first = state.beneficiaries.find(person => person.id === candidates[0].id)
      return format(t.askWhich, {
        name: first ? displayName(first, state.lang) : candidates[0].name,
        items: candidates.map(person => person.husband_name
          ? format(t.whichItem, { h: person.husband_name }) : person.village ?? '').filter(Boolean).join(' '),
      })
    }
    case 'category': return t.askCategory
    case 'activity': return t.askActivity
    case 'gestation_or_age_months': return t.askGestation
    case 'next_visit_date': return format(draft.next_visit_place ? t.askDatePlace : t.askDate, {
      name, place: draft.next_visit_place ? placeLabels[state.lang][draft.next_visit_place] : '',
    })
    case 'correction_field': return t.askCorrection
    case 'confirm': return confirmSentence(draft, state.lang, state.beneficiaries, state.serverToday)
  }
}

function ask(state: State, field: Asking, prefix: string[] = []): Transition {
  const phase = field === 'confirm' ? 'confirming' : field === 'correction_field' ? 'correcting' : 'clarifying'
  const next: State = { ...state, phase, asking: field, listenMode: 'answer', interim: '' }
  const effects: Effect[] = [{ type: 'stopAudio' }]
  if (field === 'confirm' && !next.idempotencyKey) effects.push({ type: 'key' })
  return speak(next, [...prefix, question(next, field)], 'listen', ...effects)
}

function proceed(state: State, prefix: string[] = []): Transition {
  const draft = state.queue[0]
  const next = replaceDraft(state, draft)
  const field = draft.ambiguous.beneficiary?.length ? 'beneficiary' : next.queue[0].missing[0]
  return ask(next, field ?? 'confirm', prefix)
}

function startDraft(state: State, prefix: string[] = []): Transition {
  const danger = state.queue[0].danger_signs.length ? [strings[state.lang].danger] : []
  return proceed(state, [...prefix, ...danger])
}

function failed(state: State): Transition {
  const failures = state.failures + 1
  const chips = failures >= 2
  const phase = state.asking === 'confirm' ? 'confirming' : state.asking === 'correction_field' ? 'correcting' :
    state.asking ? 'clarifying' : chips ? 'idle' : 'listening'
  return speak({ ...state, failures, chips, phase, interim: '',
    demoOpen: state.demoOpen || (chips && state.listenMode === 'new_visit') },
  [strings[state.lang].retry], chips ? 'none' : 'listen')
}

function correction(state: State, field: Field | null): Transition {
  if (!state.queue[0]) return result(state)
  const next = { ...state, failures: 0, chips: false }
  return field ? ask(replaceDraft(next, clearField(next.queue[0], field)), field) : ask(next, 'correction_field')
}

function confirm(state: State): Transition {
  const draft = state.queue[0]
  if (state.phase !== 'confirming' || state.asking !== 'confirm' || !state.idempotencyKey ||
      !draft || draft.beneficiary_id === null || !draft.category || !draft.activity || computeMissing(draft).length) {
    return result(state)
  }
  const { beneficiary_id, category, activity, visit_date, services_given, danger_signs,
    gestation_or_age_months, next_visit_date, next_visit_place, source_text } = draft
  return result({ ...state, phase: 'saving', afterSpeak: 'none', notice: null, interim: '' }, { type: 'stopAudio' },
    { type: 'save', payload: { idempotency_key: state.idempotencyKey, beneficiary_id, category, activity,
      visit_date, services_given, danger_signs, gestation_or_age_months, next_visit_date, next_visit_place,
      transcript: source_text, language: state.lang } })
}

function transcript(state: State, text: string, confidence: number | null): Transition {
  if (state.phase === 'saving' || state.phase === 'interpreting') return result(state)
  if (!text.trim() || (confidence !== null && confidence < 0.6)) return failed(state)
  const context = state.listenMode === 'answer' && state.queue[0] && state.asking
    ? { draft: state.queue[0], asking_field: state.asking } : undefined
  // A confirmation turn remains confirming until its answer arrives, so save has one phase gate.
  return result({ ...state, heard: text, interim: '', afterSpeak: 'none',
    phase: state.phase === 'confirming' ? 'confirming' : 'interpreting' },
  { type: 'stopAudio' }, { type: 'interpret', transcript: text, language: state.lang, context })
}

export function reduce(state: State, event: Event): Transition {
  const t = strings[state.lang]
  switch (event.type) {
    case 'MIC_TAP': {
      if (['saving', 'interpreting'].includes(state.phase)) return result(state)
      if (state.phase === 'listening' && state.afterSpeak === 'none') return result(state, { type: 'stopListening' })
      if (state.asking) return result({ ...state, paused: false, listenMode: 'answer', afterSpeak: 'none' },
        { type: 'stopAudio' }, { type: 'listen', mode: 'answer' })
      return result({ ...state, phase: 'listening', listenMode: 'new_visit', paused: false, interim: '',
        queue: [], asking: null, lines: [], heard: '', idempotencyKey: null, afterSpeak: 'none' },
      { type: 'stopAudio' }, { type: 'listen', mode: 'new_visit' })
    }
    case 'STOP_LISTENING': return result(state, { type: 'stopListening' })
    case 'INTERIM': return result({ ...state, interim: event.text })
    case 'TRANSCRIPT_FINAL': return transcript(state, event.text, event.confidence)
    case 'SILENCE': return failed(state)
    case 'INTERPRET_FAILED': {
      const next = failed(state).state
      return result({ ...next, phase: state.asking ? next.phase : 'idle', notice: 'network',
        demoOpen: true, chips: Boolean(state.asking), afterSpeak: 'none' })
    }
    case 'STT_ERROR': {
      if (event.code === 'cloud') return result(state)
      if (event.code === 'other') return failed(state)
      const notice = event.code === 'network' || event.code === 'unsupported' ? event.code : 'micDenied'
      return result({ ...state, notice, demoOpen: true, afterSpeak: 'none', interim: '',
        phase: state.listenMode === 'new_visit' ? 'idle' : state.phase, chips: state.listenMode === 'answer' })
    }
    case 'INTERPRETED': {
      const response = event.response
      const next = { ...state, serverToday: response.today }
      if (state.phase === 'saving' || state.phase === 'saved') return result(state)
      switch (response.intent) {
        case 'record_visit':
          return state.listenMode === 'new_visit' && response.drafts.length
            ? startDraft({ ...next, queue: response.drafts, total: response.drafts.length, position: 1,
              failures: 0, chips: false, idempotencyKey: null }) : failed(next)
        case 'answer': {
          const merged = response.drafts[0]
          const updated = merged && state.queue[0] ? replaceDraft(next, merged) : next
          if (!response.answered) {
            const danger = merged?.danger_signs.some(sign => !state.queue[0]?.danger_signs.includes(sign))
            const retry = failed(updated)
            return danger ? speak(retry.state, [t.danger, t.retry], retry.state.afterSpeak) : retry
          }
          if (response.correction_field) return correction(updated, response.correction_field)
          if (!merged || !state.queue[0]) return failed(next)
          const danger = merged.danger_signs.some(sign => !state.queue[0].danger_signs.includes(sign))
          return proceed({ ...updated, failures: 0, chips: false }, danger ? [t.danger] : [])
        }
        case 'confirm_yes': return confirm(next)
        case 'confirm_no': return state.phase === 'confirming' ? correction(next, response.correction_field) : result(state)
        case 'command': {
          const phase = state.asking === 'confirm' ? 'confirming' : state.asking === 'correction_field' ? 'correcting' :
            state.asking ? 'clarifying' : 'idle'
          const restored = { ...next, phase } satisfies State
          switch (response.command) {
            case 'repeat': return speak(restored, state.lines, state.asking && !state.paused ? 'listen' : 'none', { type: 'stopAudio' })
            case 'stop': return result({ ...restored, paused: true, afterSpeak: 'none' }, { type: 'stopAudio' })
            case 'cancel': return speak({ ...restored, phase: 'idle', queue: [], asking: null, listenMode: null,
              position: 0, total: 0, failures: 0, chips: false, idempotencyKey: null, heard: '', interim: '' },
              [t.cancelled], 'none', { type: 'stopAudio' })
            case 'back':
              if (state.asking === 'confirm') return correction(restored, null)
              if (restored.phase === 'clarifying' && state.asking) return ask(restored, state.asking)
              return result(restored)
            default: return result(restored)
          }
        }
        case 'unknown': return failed(next)
      }
    }
    case 'TTS_DONE':
      return state.afterSpeak === 'listen' && !state.paused && state.listenMode
        ? result({ ...state, afterSpeak: 'none' }, { type: 'listen', mode: state.listenMode }) : result(state)
    case 'TAP_CHOICE':
      if (!state.queue[0] || !['clarifying', 'correcting'].includes(state.phase) || state.asking !== event.field) return result(state)
      if (event.field === 'correction_field') return correction(state, event.value as Field)
      return proceed(replaceDraft({ ...state, chips: false, failures: 0 },
        applyChoice(state.queue[0], event.field, event.value, state.beneficiaries)))
    case 'TAP_YES': return confirm(state)
    case 'TAP_NO': return state.phase === 'confirming' ? correction(state, null) : result(state)
    case 'SAVED': {
      if (state.phase !== 'saving') return result(state)
      const next = { ...state, results: [...state.results, event.response], failures: 0 }
      if (state.queue.length > 1) return startDraft({ ...next, queue: state.queue.slice(1),
        position: state.position + 1, idempotencyKey: null }, [t.saved])
      return speak({ ...next, phase: 'saved', asking: null, listenMode: null, idempotencyKey: null },
        event.response.followup ? [t.saved, t.remindersSet] : [t.saved], 'none')
    }
    case 'SAVE_FAILED': {
      if (state.phase !== 'saving') return result(state)
      const error = event.body.error
      if (event.status === 422 && error) {
        const aliases: Record<string, Field> = { beneficiary_id: 'beneficiary' }
        const rawField = [...error.missing, ...Object.keys(error.invalid)].find(item =>
          fields.includes((aliases[item] ?? item) as Field))
        if (rawField) {
          const field = (aliases[rawField] ?? rawField) as Field
          return correction(state, field)
        }
      }
      return result({ ...state, phase: 'confirming', notice: 'saveFailed', afterSpeak: 'none' })
    }
    case 'SET_LANG': return ['idle', 'saved'].includes(state.phase) ? result({ ...state, lang: event.lang }) : result(state)
    case 'DEMO_UTTERANCE': {
      if (state.phase === 'interpreting' || state.phase === 'saving') return result(state)
      const newVisit = !state.asking
      return transcript({ ...state, lang: event.lang, paused: false,
        listenMode: newVisit ? 'new_visit' : 'answer', ...(newVisit && { phase: 'listening', queue: [], asking: null }) },
      event.text, null)
    }
    case 'BENEFICIARIES_LOADED': return result({ ...state, beneficiaries: event.beneficiaries })
    case 'SERVER_TODAY': return result({ ...state, serverToday: event.today })
    case 'NOTICE': return result({ ...state, notice: event.notice,
      demoOpen: state.demoOpen || ['micDenied', 'unsupported', 'network'].includes(event.notice) })
    case 'TOGGLE_DEMO': return result({ ...state, demoOpen: !state.demoOpen })
    case 'KEY': return result({ ...state, idempotencyKey: state.idempotencyKey ?? event.uuid })
  }
}
