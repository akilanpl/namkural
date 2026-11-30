import type { Beneficiary, Draft, Field } from '../api/types'

export const followupActivities = ['anc_visit', 'immunisation', 'follow_up']
export const categories = ['pregnant', 'newborn', 'child', 'tb', 'other'] as const
export const activities = ['anc_visit', 'immunisation', 'follow_up', 'awareness', 'referral', 'counselling'] as const
export const fields = ['beneficiary', 'category', 'gestation_or_age_months', 'activity', 'next_visit_date'] as const

export function computeMissing(draft: Draft): Field[] {
  const missing: Field[] = []
  if (draft.beneficiary_id === null) missing.push('beneficiary')
  if (draft.category === null) missing.push('category')
  if (draft.activity === null) missing.push('activity')
  if (draft.activity && followupActivities.includes(draft.activity) && draft.next_visit_date === null) {
    missing.push('next_visit_date')
  }
  return [...new Set([...missing, ...(draft.field_conflicts ?? [])])]
}

export function clearField(draft: Draft, field: Field): Draft {
  const field_confidence = { ...draft.field_confidence }
  if (field === 'beneficiary') {
    const category = field_confidence.category === 0.7 ? null : draft.category
    if (category === null) delete field_confidence.category
    delete field_confidence.beneficiary_id
    delete field_confidence.beneficiary_name
    return { ...draft, beneficiary_id: null, beneficiary_name: null, beneficiary_mention: null, ambiguous: {}, category, field_confidence }
  }
  delete field_confidence[field]
  return { ...draft, [field]: null, field_confidence }
}

export function applyChoice(draft: Draft, field: Field, value: string | number, people: Beneficiary[], _explicitIdentity = false): Draft {
  const field_confidence = { ...draft.field_confidence }
  if (field === 'beneficiary') {
    const person = people.find(person => person.id === value)
    if (!person) return draft
    field_confidence.beneficiary_id = 1
    field_confidence.beneficiary_name = 1
    const useRegister = !draft.category || draft.field_provenance?.category === 'register'
    if (useRegister) field_confidence.category = 0.7
    return { ...draft, beneficiary_id: person.id, beneficiary_name: person.name,
      category: useRegister ? person.category : draft.category, ambiguous: {}, field_confidence,
      field_provenance: useRegister ? { ...draft.field_provenance, category: 'register' } : draft.field_provenance }
  }
  field_confidence[field] = 1
  return { ...draft, [field]: value, field_confidence,
    ...(draft.field_conflicts && { field_conflicts: draft.field_conflicts.filter(conflict => conflict !== field) }),
    ...(draft.field_provenance && { field_provenance: { ...draft.field_provenance, [field]: 'user_corrected' as const } }) }
}
