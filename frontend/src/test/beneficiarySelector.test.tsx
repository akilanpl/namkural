import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import type { Beneficiary, Draft } from '../api/types'
import { Chips } from '../components/Chips'
import { initialState, reduce } from '../dialogue/reducer'

const people: Beneficiary[] = [
  { id: 1, name: 'Lakshmi', husband_name: 'Murugan', category: 'pregnant', village: null, husband_aliases: [], aliases: [], gestation_or_age_months: 7 },
  { id: 2, name: 'Lakshmi', husband_name: 'Selvam', category: 'other', village: null, husband_aliases: [], aliases: [], gestation_or_age_months: null },
  { id: 3, name: 'Keerthi', husband_name: 'Suresh', category: 'other', village: null, husband_aliases: [], aliases: [], gestation_or_age_months: null },
]
const draft: Draft = {
  beneficiary_id: null, beneficiary_name: null, beneficiary_mention: 'Lakshmi', category: 'pregnant', activity: 'follow_up',
  gestation_or_age_months: 7, next_visit_date: null, next_visit_place: 'PHC', visit_date: '2026-11-29',
  services_given: [], danger_signs: [], field_confidence: {}, missing: ['beneficiary', 'next_visit_date'],
  ambiguous: { beneficiary: people.slice(0, 2) }, source_text: 'Lakshmi, seven months pregnant',
}
const state = { ...initialState('en'), manualTurns: true, phase: 'clarifying' as const, asking: 'beneficiary' as const,
  beneficiaries: people, queue: [draft] }

it('shows exactly the matching Lakshmi choices as soon as identity is ambiguous', () => {
  const html = renderToStaticMarkup(<Chips state={state} dispatch={vi.fn()} />)
  expect(html).toContain('Lakshmi · Murugan')
  expect(html).toContain('Lakshmi · Selvam')
  expect(html).not.toContain('Keerthi')
  expect(html.match(/<button/g)).toHaveLength(2)
  expect(reduce(state, { type: 'TAP_CHOICE', field: 'beneficiary', value: 3 }).state).toBe(state)
})

it('shows search with zero choices when no matching name is known', () => {
  const html = renderToStaticMarkup(<Chips state={{ ...state, queue: [{ ...draft, ambiguous: {} }] }} dispatch={vi.fn()} />)
  expect(html).toContain('Search register by name')
  expect(html).not.toContain('<button')
})

it('starts a new interpretation for edited text without carrying a confirmation token', () => {
  const result = reduce({ ...state, confirmationToken: 'prior-token' }, { type: 'CORRECT_TRANSCRIPT', text: 'Lakshmi wife of Murugan' })
  expect(result.state).toMatchObject({ originalTranscript: draft.source_text, correctedTranscript: 'Lakshmi wife of Murugan',
    confirmationToken: null, queue: [], phase: 'interpreting' })
  expect(result.effects.map(effect => effect.type)).toEqual(['stopAudio', 'interpret'])
})
