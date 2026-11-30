import type { Asking, Draft, Field, Lang, ValidationBody, VisitPayload } from '../api/types'
import { confirmSentence, displayName, draftName, format } from '../i18n/format'
import { placeLabels, strings } from '../i18n/strings'
import { applyChoice, clearField, computeMissing, fields } from './missing'
import type { Effect, Event, Notice, State, Transition } from './types'

export function initialState(lang: Lang = 'ta'): State {
  return {
    lang, phase: 'idle', listenMode: null, queue: [], position: 0, total: 0, asking: null,
    failures: 0, chips: false, lines: [], interim: '', heard: '', idempotencyKey: null, confirmationToken: null,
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
      if (!candidates?.length) return draft.beneficiary_mention
        ? format(t.unmatchedBeneficiary, { name: draft.beneficiary_mention }) : t.askBeneficiary
      const first = state.beneficiaries.find(person => person.id === candidates[0].id)
      return format(t.askWhich, {
        name: first ? displayName(first, state.lang) : candidates[0].name,
        items: candidates.map(person => {
          const registered = state.beneficiaries.find(entry => entry.id === person.id)
          const partner = state.manualTurns && state.lang === 'ta'
            ? registered?.husband_aliases.find(alias => /[\u0b80-\u0bff]/.test(alias)) ?? person.husband_name
            : person.husband_name
          return partner ? format(t.whichItem, { h: partner }) : person.village ?? ''
        }).filter(Boolean).join(' '),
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
  const next: State = { ...state, phase, asking: field, listenMode: 'answer', interim: '', confirmationToken: null }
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
  if (state.manualTurns && chips) {
    return result({ ...state, failures, chips: true, phase, interim: '', demoOpen: true,
      afterSpeak: 'none', lines: [...(state.asking ? [question(state, state.asking)] : []), strings[state.lang].typeCorrection] })
  }
  return speak({ ...state, failures, chips, phase, interim: '',
    demoOpen: state.demoOpen || (chips && state.listenMode === 'new_visit') },
  [state.manualTurns && state.asking ? question(state, state.asking) : strings[state.lang].retry], chips ? 'none' : 'listen')
}

function correction(state: State, field: Field | null): Transition {
  if (!state.queue[0]) return result(state)
  const next = { ...state, failures: 0, chips: false }
  return field ? ask(replaceDraft(next, clearField(next.queue[0], field)), field) : ask(next, 'correction_field')
}

function invalidField(error: ValidationBody['error']): Field | undefined {
  if (!error) return undefined
  const affected = [...(error.missing ?? []), ...Object.keys(error.invalid ?? {})]
  const normalized = affected.map(item => item === 'beneficiary_id' ? 'beneficiary' : item)
  return normalized.find((item): item is Field => fields.some(field => field === item))
}

function finalVisit(state: State): VisitPayload | undefined {
  const draft = state.queue[0]
  if (state.phase !== 'confirming' || state.asking !== 'confirm' || !state.idempotencyKey ||
      !draft || draft.beneficiary_id === null || !draft.category || !draft.activity ||
      draft.ambiguous.beneficiary?.length || computeMissing(draft).length) {
    return undefined
  }
  const { beneficiary_id, category, activity, visit_date, services_given, danger_signs,
    gestation_or_age_months, next_visit_date, next_visit_place, source_text } = draft
  return { idempotency_key: state.idempotencyKey, beneficiary_id, category, activity,
    visit_date, services_given, danger_signs, gestation_or_age_months, next_visit_date, next_visit_place,
    transcript: source_text, language: state.lang }
}

function confirm(state: State, token: string): Transition {
  const payload = finalVisit(state)
  if (!payload) return result(state)
  return result({ ...state, confirmationToken: token, phase: 'saving', afterSpeak: 'none',
    notice: null, interim: '' }, { type: 'stopAudio' },
  { type: 'save', payload: { ...payload, confirmation_token: token } })
}

function transcript(state: State, text: string, confidence: number | null): Transition {
  if (state.phase === 'saving' || state.phase === 'interpreting') return result(state)
  if (!text.trim() || (confidence !== null && confidence < 0.6)) return failed(state.manualTurns ? { ...state, heard: text } : state)
  const context = state.listenMode === 'answer' && state.queue[0] && state.asking
    ? { draft: state.queue[0], asking_field: state.asking,
      ...(state.asking === 'confirm' && { final_visit: finalVisit(state) }) } : undefined
  // A confirmation turn remains confirming until its answer arrives, so save has one phase gate.
  return result({ ...state, confirmationToken: null, heard: text, interim: '', afterSpeak: 'none',
    phase: state.phase === 'confirming' ? 'confirming' : 'interpreting' },
  { type: 'stopAudio' }, { type: 'interpret', transcript: text, language: state.lang, context })
}

export function reduce(state: State, event: Event): Transition {
  const t = strings[state.lang]
  switch (event.type) {
    case 'MIC_TAP': {
      if (['saving', 'interpreting'].includes(state.phase)) return result(state)
      if (state.phase === 'listening' && state.afterSpeak === 'none') return result(state, { type: 'stopListening' })
      if (state.asking) return result({ ...state, paused: false, listenMode: 'answer', afterSpeak: 'none', notice: null },
        { type: 'stopAudio' }, { type: 'listen', mode: 'answer' })
      return result({ ...state, phase: 'listening', listenMode: 'new_visit', paused: false, interim: '', notice: null,
        queue: [], asking: null, lines: [], heard: '', originalTranscript: undefined, correctedTranscript: undefined, idempotencyKey: null, confirmationToken: null, afterSpeak: 'none' },
      { type: 'stopAudio' }, { type: 'listen', mode: 'new_visit' })
    }
    case 'CANCEL_AUDIO':
      return result({ ...state, phase: state.asking ? state.phase : 'idle', paused: true,
        interim: '', afterSpeak: 'none' }, { type: 'stopAudio' })
    case 'STOP_LISTENING': return result(state, { type: 'stopListening' })
    case 'INTERIM': return result({ ...state, interim: event.text })
    case 'TRANSCRIPT_FINAL': return transcript(state, event.text, event.confidence)
    case 'SILENCE': {
      const next = failed(state)
      return { ...next, state: { ...next.state, notice: 'speechSilent' } }
    }
    case 'INTERPRET_FAILED': {
      const next = failed(state).state
      return result({ ...next, phase: state.asking ? next.phase : 'idle', notice: 'network',
        demoOpen: true, chips: Boolean(state.asking), afterSpeak: 'none' })
    }
    case 'STT_ERROR': {
      const notice: Notice = {
        silent: 'speechSilent', cloud: 'transcriptionFailed', network: 'speechNetwork', unsupported: 'unsupported', denied: 'micDenied',
        'service-blocked': 'speechBlocked', 'no-mic': 'noMic', other: 'speechInterrupted',
      }[event.code] as Notice
      return result({ ...state, notice, demoOpen: true, afterSpeak: 'none', interim: '',
        phase: state.listenMode === 'new_visit' ? 'idle' : state.phase, chips: state.listenMode === 'answer' })
    }
    case 'INTERPRETED': {
      const response = event.response
      const next = { ...state, serverToday: response.today }
      if (state.phase === 'saving' || state.phase === 'saved') return result(state)
      if (response.warnings.includes('care_intent_unclear')) return result({
        ...next, phase: 'idle', listenMode: null, asking: null, demoOpen: true, notice: 'careIntentUnclear',
      })
      switch (response.intent) {
        case 'record_visit':
          return state.listenMode === 'new_visit' && response.drafts.length
            ? startDraft({ ...next, queue: response.drafts, total: response.drafts.length, position: 1,
              failures: 0, chips: false, idempotencyKey: null }) : failed(next)
        case 'answer': {
          const merged = response.drafts[0] && { ...response.drafts[0] }
          const prior = state.queue[0]
          if (merged && prior) {
            const retained = Object.keys(prior.field_provenance ?? {}).filter(key =>
              prior.field_provenance?.[key] === 'user_corrected' && key !== state.asking)
            for (const key of retained) {
              if (key === 'beneficiary' && state.asking !== 'beneficiary') {
                Object.assign(merged, { beneficiary_id: prior.beneficiary_id, beneficiary_name: prior.beneficiary_name,
                  ambiguous: { ...merged.ambiguous, beneficiary: prior.ambiguous.beneficiary } })
              } else if (key !== 'beneficiary_id' && key in prior && key in merged) {
                Object.assign(merged, { [key]: prior[key as keyof Draft] })
              }
              merged.field_provenance = { ...merged.field_provenance, [key]: 'user_corrected' }
            }
          }
          const updated = merged && state.queue[0] ? replaceDraft(next, merged) : next
          if (!response.answered) {
            if (state.manualTurns && state.asking === 'beneficiary' &&
                !state.queue[0]?.ambiguous.beneficiary?.length && merged?.ambiguous.beneficiary?.length) {
              return ask({ ...updated, failures: 0, chips: false }, 'beneficiary')
            }
            const danger = merged?.danger_signs.some(sign => !state.queue[0]?.danger_signs.includes(sign))
            const retry = failed(updated)
            return danger ? speak(retry.state, [t.danger, t.retry], retry.state.afterSpeak) : retry
          }
          if (response.correction_field) return correction(updated, response.correction_field)
          if (!merged || !state.queue[0]) return failed(next)
          const danger = merged.danger_signs.some(sign => !state.queue[0].danger_signs.includes(sign))
          return proceed({ ...updated, failures: 0, chips: false }, danger ? [t.danger] : [])
        }
        case 'confirm_yes': {
          if (state.phase !== 'confirming') return result(state)
          if (response.confirmation_token) return confirm(next, response.confirmation_token)
          const field = invalidField(response.confirmation_error)
          return field ? correction(next, field) : failed(next)
        }
        case 'confirm_no': return state.phase === 'confirming' ? correction(next, response.correction_field) : result(state)
        case 'command': {
          const phase = state.asking === 'confirm' ? 'confirming' : state.asking === 'correction_field' ? 'correcting' :
            state.asking ? 'clarifying' : 'idle'
          const restored = { ...next, phase } satisfies State
          switch (response.command) {
            case 'repeat': return speak(restored, state.lines, state.asking && !state.paused ? 'listen' : 'none', { type: 'stopAudio' })
            case 'stop': return result({ ...restored, paused: true, afterSpeak: 'none' }, { type: 'stopAudio' })
            case 'cancel': return speak({ ...restored, phase: 'idle', queue: [], asking: null, listenMode: null,
              position: 0, total: 0, failures: 0, chips: false, idempotencyKey: null, confirmationToken: null, heard: '', interim: '' },
              [t.cancelled], 'none', { type: 'stopAudio' })
            case 'back':
              if (state.asking === 'confirm') return correction(restored, null)
              if (restored.phase === 'clarifying' && state.asking) return ask(restored, state.asking)
              return result(restored)
            default: return result(restored)
          }
        }
        case 'care_action': return result(next)
        case 'unknown': return failed(next)
      }
    }
    case 'TTS_DONE':
      return state.afterSpeak === 'listen' && !state.paused && state.listenMode
        ? result({ ...state, afterSpeak: 'none' }, { type: 'listen', mode: state.listenMode }) : result(state)
    case 'TAP_CHOICE':
      if (event.field === 'beneficiary' && state.queue[0]?.ambiguous.beneficiary?.length &&
          !state.queue[0].ambiguous.beneficiary.some(candidate => candidate.id === event.value)) return result(state)
      if (!state.queue[0] || !['clarifying', 'correcting'].includes(state.phase) || state.asking !== event.field) return result(state)
      if (event.field === 'correction_field') return correction(state, event.value as Field)
      return proceed(replaceDraft({ ...state, chips: false, failures: 0 },
        applyChoice(state.queue[0], event.field, event.value, state.beneficiaries, state.manualTurns)))
    case 'TAP_YES':
      if (!finalVisit(state)) return result(state)
      return state.confirmationToken ? confirm(state, state.confirmationToken) : transcript(state, t.yes, null)
    case 'CONFIRMATION_EXPIRED':
      return result({ ...state, confirmationToken: null })
    case 'TAP_NO': return state.phase === 'confirming' ? correction(state, null) : result(state)
    case 'SAVED': {
      if (state.phase !== 'saving') return result(state)
      const next = { ...state, results: [...state.results, event.response], failures: 0, confirmationToken: null }
      if (state.queue.length > 1) return startDraft({ ...next, queue: state.queue.slice(1),
        position: state.position + 1, idempotencyKey: null }, [t.saved])
      return speak({ ...next, phase: 'saved', asking: null, listenMode: null, idempotencyKey: null },
        event.response.followup ? [t.saved, t.remindersSet] : [t.saved], 'none')
    }
    case 'SAVE_FAILED': {
      if (state.phase !== 'saving') return result(state)
      const error = event.body.error
      if (event.status === 409 && error?.code.startsWith('confirmation_')) {
        return ask({ ...state, notice: 'saveFailed' }, 'confirm')
      }
      const field = event.status === 422 ? invalidField(error) : undefined
      if (field) return correction(state, field)
      return result({ ...state, phase: 'confirming', notice: 'saveFailed', afterSpeak: 'none' })
    }
    case 'SET_LANG': return ['idle', 'saved'].includes(state.phase) ? result({ ...state, lang: event.lang }) : result(state)
    case 'DISCARD_VISIT':
      if (state.phase === 'saving' || !state.queue.length) return result(state)
      return result({ ...initialState(state.lang), manualTurns: state.manualTurns, beneficiaries: state.beneficiaries,
        results: state.results, serverToday: state.serverToday }, { type: 'stopAudio' })
    case 'EDIT_VISIT': {
      const draft = state.queue[0]
      if (!draft || !['confirming', 'clarifying', 'correcting'].includes(state.phase)) return result(state)
      const changes = event.changes
      const person = state.beneficiaries.find(p => p.id === changes.beneficiary_id)
      if (changes.beneficiary_id != null && !person) return result(state)
      const edited = { ...draft, ...changes, field_provenance: { ...draft.field_provenance },
        field_conflicts: draft.field_conflicts?.filter(field => !(field in changes) &&
          !(field === 'beneficiary' && 'beneficiary_id' in changes)) }
      edited.field_evidence = { ...draft.field_evidence }
      for (const field of Object.keys(changes)) {
        edited.field_provenance[field] = 'user_corrected'
        delete edited.field_evidence[field]
      }
      if ('beneficiary_id' in changes) {
        edited.beneficiary_name = person?.name ?? null
        if (!('category' in changes) && (!draft.category || draft.field_provenance?.category === 'register')) {
          edited.category = person?.category ?? null
          edited.field_confidence = { ...draft.field_confidence, category: person ? 0.7 : 0 }
          if (person) edited.field_provenance.category = 'register'
          else delete edited.field_provenance.category
        }
        edited.ambiguous = {}
        edited.field_provenance.beneficiary = 'user_corrected'
        delete edited.field_evidence.beneficiary
      }
      return proceed({ ...replaceDraft(state, edited), confirmationToken: null })
    }
    case 'CORRECT_TRANSCRIPT': {
      const original = state.originalTranscript ?? state.queue[0]?.source_text ?? state.heard
      if (!original || !event.text.trim() || !['idle', 'listening', 'clarifying', 'confirming', 'correcting'].includes(state.phase)) return result(state)
      return transcript({ ...state, originalTranscript: original, correctedTranscript: event.text,
        phase: 'listening', listenMode: 'new_visit', asking: null, queue: [], lines: [],
        idempotencyKey: null, confirmationToken: null, failures: 0, chips: false }, event.text, null)
    }
    case 'DEMO_UTTERANCE': {
      if (state.phase === 'interpreting' || state.phase === 'saving') return result(state)
      const newVisit = !state.asking
      return transcript({ ...state, lang: event.lang, paused: false, notice: state.manualTurns ? null : state.notice,
        listenMode: newVisit ? 'new_visit' : 'answer', ...(newVisit && { phase: 'listening', queue: [], asking: null, originalTranscript: undefined, correctedTranscript: undefined }) },
      event.text, null)
    }
    case 'BENEFICIARIES_LOADED': return result({ ...state, beneficiaries: event.beneficiaries })
    case 'SERVER_TODAY': return result({ ...state, serverToday: event.today })
    case 'NOTICE': return result({ ...state, notice: event.notice,
      demoOpen: state.demoOpen || ['micDenied', 'unsupported', 'network', 'voiceUnavailable'].includes(event.notice) })
    case 'TOGGLE_DEMO': return result({ ...state, demoOpen: !state.demoOpen })
    case 'KEY': return result({ ...state, idempotencyKey: state.idempotencyKey ?? event.uuid })
  }
}
