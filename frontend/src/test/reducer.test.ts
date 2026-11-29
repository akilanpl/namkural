import { expect, it } from 'vitest'
import type { Beneficiary, Draft, Interpretation, SaveResult } from '../api/types'
import { initialState, reduce } from '../dialogue/reducer'
import type { Event, State } from '../dialogue/types'
import { demos, strings } from '../i18n/strings'

const people: Beneficiary[] = [
  { id: 1, name: 'Lakshmi', aliases: ['Lakshmi', 'லட்சுமி'], husband_name: 'Murugan', village: 'Pudur', category: 'pregnant',
    husband_aliases: [], gestation_or_age_months: 6 },
  { id: 2, name: 'Lakshmi', aliases: ['Lakshmi', 'லட்சுமி'], husband_name: 'Selvam', village: 'Melur', category: 'tb',
    husband_aliases: [], gestation_or_age_months: null },
]
const today = '2026-12-02'
const t = strings.ta
const draft: Draft = { beneficiary_id: 1, beneficiary_name: 'Lakshmi', category: 'pregnant', activity: 'follow_up',
  gestation_or_age_months: 7, next_visit_date: null, next_visit_place: 'PHC', visit_date: today,
  services_given: [], danger_signs: [], field_confidence: {}, missing: ['next_visit_date'], ambiguous: {}, source_text: demos.ta }
const complete: Draft = { ...draft, next_visit_date: '2026-12-08', missing: [] }
const uuid = '1234567890abcdef'
const confirmationToken = 'test-confirmation-token'
const finalVisit = {
  idempotency_key: uuid, beneficiary_id: 1, category: 'pregnant', activity: 'follow_up',
  visit_date: today, services_given: [], danger_signs: [], gestation_or_age_months: 7,
  next_visit_date: '2026-12-08', next_visit_place: 'PHC', transcript: demos.ta, language: 'ta',
}
const approved = () => interpret('confirm_yes', { confirmation_token: confirmationToken })
const final = (text: string): Event => ({ type: 'TRANSCRIPT_FINAL', text, confidence: null })
const interpret = (intent: Interpretation['intent'], fields: Partial<Interpretation> = {}): Event => ({
  type: 'INTERPRETED',
  response: { drafts: [], engine: 'rules', warnings: [], today, intent, command: null, correction_field: null, answered: false, ...fields },
})
const saved: SaveResult = {
  duplicate: false, visit: { id: 15, created_at: today + 'T10:00:00+05:30', beneficiary_id: 1, category: 'pregnant',
    activity: 'follow_up', idempotency_key: uuid, visit_date: today, services_given: [], danger_signs: [],
    gestation_or_age_months: 7, next_visit_date: '2026-12-08', next_visit_place: 'PHC', transcript: demos.ta, language: 'ta' },
  followup: { id: 15, visit_id: 15, beneficiary_id: 1, due_date: '2026-12-08', place: 'PHC', status: 'open',
    done_at: null, reminder_times: ['2026-12-07T08:00:00+05:30', '2026-12-08T08:00:00+05:30'] },
}

function flow(start: State = { ...initialState(), beneficiaries: people }) {
  let state = start
  return {
    get state() { return state },
    send(event: Event) {
      const result = reduce(state, event)
      if (result.effects.some(effect => effect.type === 'save')) {
        expect(state.phase).toBe('confirming')
        expect(event.type === 'TAP_YES' || (event.type === 'INTERPRETED' && event.response.intent === 'confirm_yes')).toBe(true)
      }
      state = result.state
      return result.effects
    },
  }
}

function begin(...drafts: Draft[]) {
  const scenario = flow()
  scenario.send({ type: 'MIC_TAP' })
  scenario.send(final(demos.ta))
  const effects = scenario.send(interpret('record_visit', { drafts }))
  return { scenario, effects }
}

it('S1 asks the missing date, reads back and saves only on spoken Yes', () => {
  const f = flow()
  expect(f.send({ type: 'MIC_TAP' })).toEqual([{ type: 'stopAudio' }, { type: 'listen', mode: 'new_visit' }])
  expect(f.state.phase).toBe('listening')
  expect(f.send(final(demos.ta))).toContainEqual({ type: 'interpret', transcript: demos.ta, language: 'ta', context: undefined })
  expect(f.state.phase).toBe('interpreting')
  expect(f.send(interpret('record_visit', { drafts: [draft] }))).toContainEqual({
    type: 'speak', lines: ['லட்சுமி — அடுத்த PHC வருகை எப்போது?'], afterSpeak: 'listen',
  })
  expect(f.state).toMatchObject({ phase: 'clarifying', asking: 'next_visit_date' })
  expect(f.send({ type: 'TTS_DONE' })).toEqual([{ type: 'listen', mode: 'answer' }])
  expect(f.send(final('வர செவ்வாய்'))).toContainEqual({
    type: 'interpret', transcript: 'வர செவ்வாய்', language: 'ta', context: { draft, asking_field: 'next_visit_date' },
  })
  expect(f.send(interpret('answer', { drafts: [complete], answered: true }))).toEqual([
    { type: 'stopAudio' }, { type: 'key' },
    { type: 'speak', lines: ['லட்சுமி, 7 மாத கர்ப்பிணி, தொடர் வருகை, அடுத்த வருகை செவ்வாய்க்கிழமை, டிசம்பர் 8, PHC. சரியா?'], afterSpeak: 'listen' },
  ])
  expect(f.state.phase).toBe('confirming')
  expect(f.send({ type: 'KEY', uuid })).toEqual([])
  expect(f.send(final('ஆமாம்'))).toContainEqual({
    type: 'interpret', transcript: 'ஆமாம்', language: 'ta', context: { draft: complete, asking_field: 'confirm', final_visit: finalVisit },
  })
  expect(f.send(approved())).toContainEqual(expect.objectContaining({
    type: 'save', payload: expect.objectContaining({ idempotency_key: uuid, next_visit_date: '2026-12-08', confirmation_token: confirmationToken }),
  }))
  expect(f.state.phase).toBe('saving')
  expect(f.send({ type: 'SAVED', response: saved })).toEqual([
    { type: 'speak', lines: [t.saved, t.remindersSet], afterSpeak: 'none' },
  ])
  expect(f.state).toMatchObject({ phase: 'saved', results: [saved], confirmationToken: null })
})

it('S2 asks which beneficiary and retains a narrowed set after an unresolved answer', () => {
  const third = { ...people[0], id: 9, husband_name: 'Ravi' }
  const ambiguous = { ...draft, beneficiary_id: null, beneficiary_name: null, category: null,
    ambiguous: { beneficiary: [...people, third] } }
  const { scenario: f, effects } = begin(ambiguous)
  expect(f.state.asking).toBe('beneficiary')
  expect(effects).toContainEqual({ type: 'speak', lines: ['எந்த லட்சுமி? Murugan மனைவியா? Selvam மனைவியா? Ravi மனைவியா?'], afterSpeak: 'listen' })
  f.send(final('Lakshmi'))
  expect(f.send(interpret('answer', { drafts: [ambiguous] }))).toContainEqual({ type: 'speak', lines: [t.retry], afterSpeak: 'listen' })
  f.send(final('Pudur'))
  const narrowed = { ...ambiguous, ambiguous: { beneficiary: [people[0], third] } }
  expect(f.send(interpret('answer', { drafts: [narrowed] }))).toContainEqual({ type: 'speak', lines: [t.retry], afterSpeak: 'none' })
  expect(f.state.queue[0].ambiguous).toEqual(narrowed.ambiguous)
})

it('S3 stops auto-listening after two failures and applies a date chip', () => {
  const { scenario: f } = begin(draft)
  expect(f.send({ type: 'SILENCE' })).toEqual([{ type: 'speak', lines: [t.retry], afterSpeak: 'listen' }])
  expect(f.state.failures).toBe(1)
  expect(f.send({ type: 'SILENCE' })).toEqual([{ type: 'speak', lines: [t.retry], afterSpeak: 'none' }])
  expect(f.state.chips).toBe(true)
  expect(f.send({ type: 'TTS_DONE' })).toEqual([])
  expect(f.send({ type: 'TAP_CHOICE', field: 'next_visit_date', value: '2026-12-08' })).toContainEqual({ type: 'key' })
  expect(f.state).toMatchObject({ phase: 'confirming', failures: 0, chips: false })
  expect(f.state.queue[0].field_confidence.next_visit_date).toBe(1)
})

it('S4 speaks the danger line before the question', () => {
  const { scenario: f, effects } = begin({ ...draft, danger_signs: ['bleeding'] })
  expect(f.state.lines[0]).toBe(t.danger)
  expect(effects).toContainEqual({ type: 'speak', lines: [t.danger, 'லட்சுமி — அடுத்த PHC வருகை எப்போது?'], afterSpeak: 'listen' })
})

it('S5 advances progress after saving the first draft', () => {
  const { scenario: f, effects } = begin(complete, draft)
  expect(f.state).toMatchObject({ position: 1, total: 2, phase: 'confirming' })
  expect(effects).toContainEqual({ type: 'key' })
  f.send({ type: 'KEY', uuid })
  expect(f.send({ type: 'TAP_YES' })).toContainEqual({
    type: 'interpret', transcript: t.yes, language: 'ta',
    context: { draft: complete, asking_field: 'confirm', final_visit: finalVisit },
  })
  expect(f.state.confirmationToken).toBeNull()
  f.send(approved())
  expect(f.send({ type: 'SAVED', response: saved })).toContainEqual({
    type: 'speak', lines: [t.saved, 'லட்சுமி — அடுத்த PHC வருகை எப்போது?'], afterSpeak: 'listen',
  })
  expect(f.state).toMatchObject({ position: 2, total: 2, phase: 'clarifying', idempotencyKey: null })
})

it('S6 asks for the specified correction or asks which field', () => {
  const { scenario: f } = begin(complete)
  expect(f.send(interpret('confirm_no', { correction_field: 'next_visit_date' }))).toContainEqual({
    type: 'speak', lines: ['லட்சுமி — அடுத்த PHC வருகை எப்போது?'], afterSpeak: 'listen',
  })
  expect(f.state).toMatchObject({ phase: 'clarifying', asking: 'next_visit_date' })
  expect(f.state.queue[0].next_visit_date).toBeNull()
  const { scenario: g } = begin(complete)
  expect(g.send(interpret('confirm_no'))).toContainEqual({ type: 'speak', lines: [t.askCorrection], afterSpeak: 'listen' })
  expect(g.state).toMatchObject({ phase: 'correcting', asking: 'correction_field' })
})

it('S7 repeats, pauses, goes back and cancels', () => {
  const { scenario: f } = begin(complete)
  expect(f.send(interpret('command', { command: 'repeat' }))).toContainEqual({ type: 'speak', lines: f.state.lines, afterSpeak: 'listen' })
  expect(f.send(interpret('command', { command: 'stop' }))).toEqual([{ type: 'stopAudio' }])
  expect(f.state.paused).toBe(true)
  expect(f.send({ type: 'TTS_DONE' })).toEqual([])
  expect(f.send({ type: 'MIC_TAP' })).toEqual([{ type: 'stopAudio' }, { type: 'listen', mode: 'answer' }])
  expect(f.state.paused).toBe(false)
  expect(f.send(interpret('command', { command: 'back' }))).toContainEqual({ type: 'speak', lines: [t.askCorrection], afterSpeak: 'listen' })
  expect(f.state.phase).toBe('correcting')
  expect(f.send(interpret('command', { command: 'cancel' }))).toContainEqual({ type: 'speak', lines: [t.cancelled], afterSpeak: 'none' })
  expect(f.state).toMatchObject({ phase: 'idle', queue: [] })
})

it('S8 rejects confirmation while clarifying and a duplicate confirmation while saving', () => {
  const { scenario: f } = begin(draft)
  expect(f.send(interpret('confirm_yes'))).toEqual([])
  expect(f.state.phase).toBe('clarifying')
  const { scenario: g } = begin(complete)
  g.send({ type: 'KEY', uuid })
  expect(g.send(approved()).filter(effect => effect.type === 'save')).toHaveLength(1)
  expect(g.send(approved())).toEqual([])
  expect(g.state.phase).toBe('saving')
})

it('S9 repairs a 422 field and retries other failures using the original key', () => {
  const { scenario: f } = begin(complete)
  f.send({ type: 'KEY', uuid })
  f.send({ type: 'TAP_YES' })
  f.send(approved())
  expect(f.send({ type: 'SAVE_FAILED', status: 422, body: {
    error: { code: 'validation_failed', missing: ['next_visit_date'], invalid: {} },
  } })).toContainEqual({ type: 'speak', lines: ['லட்சுமி — அடுத்த PHC வருகை எப்போது?'], afterSpeak: 'listen' })
  expect(f.state).toMatchObject({ phase: 'clarifying', asking: 'next_visit_date' })
  const { scenario: g } = begin(complete)
  g.send({ type: 'KEY', uuid })
  g.send({ type: 'TAP_YES' })
  const first = g.send(approved())
  expect(g.send({ type: 'SAVE_FAILED', status: 500, body: {} })).toEqual([])
  expect(g.state).toMatchObject({ phase: 'confirming', notice: 'saveFailed', idempotencyKey: uuid })
  expect(g.send({ type: 'TAP_YES' })).toEqual(first)
})

it('S10 sends Demo input through the same interpretation effect', () => {
  const f = flow()
  expect(f.send({ type: 'DEMO_UTTERANCE', lang: 'hi', text: demos.hi })).toContainEqual({
    type: 'interpret', language: 'hi', transcript: demos.hi, context: undefined,
  })
  expect(f.state).toMatchObject({ phase: 'interpreting', lang: 'hi', listenMode: 'new_visit' })
  const { scenario: g } = begin(draft)
  expect(g.send({ type: 'DEMO_UTTERANCE', lang: 'ta', text: 'வர செவ்வாய்' })).toContainEqual({
    type: 'interpret', language: 'ta', transcript: 'வர செவ்வாய்', context: { draft, asking_field: 'next_visit_date' },
  })
  expect(g.state).toMatchObject({ phase: 'interpreting', listenMode: 'answer' })
})

it('rejects unapproved confirmation and does not expose a token before approval', () => {
  const { scenario: f } = begin(complete)
  f.send({ type: 'KEY', uuid })
  expect(f.state.confirmationToken).toBeNull()
  const tap = f.send({ type: 'TAP_YES' })
  expect(tap.some(effect => effect.type === 'save')).toBe(false)
  const denied = f.send(interpret('confirm_yes'))
  expect(denied.some(effect => effect.type === 'save')).toBe(false)
  expect(f.state.confirmationToken).toBeNull()
  expect(f.send(interpret('confirm_no')).some(effect => effect.type === 'save')).toBe(false)
  expect(f.state.phase).toBe('correcting')
})

it.each(['cancel', 'correction', 'expiry', 'expired server response'] as const)(
  'clears a pending token after %s', reason => {
    const { scenario: f } = begin(complete)
    f.send({ type: 'KEY', uuid })
    f.send({ type: 'TAP_YES' })
    f.send(approved())
    expect(f.state.confirmationToken).toBe(confirmationToken)
    if (reason === 'expired server response') {
      f.send({ type: 'SAVE_FAILED', status: 409, body: { error: { code: 'confirmation_expired' } } })
    } else {
      f.send({ type: 'SAVE_FAILED', status: 500, body: {} })
      if (reason === 'correction') f.send({ type: 'TAP_NO' })
      else if (reason === 'expiry') f.send({ type: 'CONFIRMATION_EXPIRED' })
      else f.send(interpret('command', { command: 'cancel' }))
    }
    expect(f.state.confirmationToken).toBeNull()
  },
)

it('reopens the applicable correction when confirmation validation rejects the draft', () => {
  const { scenario: f } = begin(complete)
  f.send({ type: 'KEY', uuid })
  f.send({ type: 'TAP_YES' })
  const effects = f.send(interpret('confirm_yes', {
    confirmation_error: { code: 'validation_failed', invalid: { next_visit_date: 'must_be_after_visit_date' } },
  }))
  expect(effects.some(effect => effect.type === 'save')).toBe(false)
  expect(f.state).toMatchObject({ phase: 'clarifying', asking: 'next_visit_date', confirmationToken: null })
})
