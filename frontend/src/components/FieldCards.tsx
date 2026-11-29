import type { Beneficiary, Draft, Lang } from '../api/types'
import { dateText, draftName } from '../i18n/format'
import { placeLabels, strings } from '../i18n/strings'

export function FieldCards({ draft, lang, people, compact = false }: { draft: Draft; lang: Lang; people: Beneficiary[]; compact?: boolean }) {
  const t = strings[lang]
  const age = draft.gestation_or_age_months
  const person = people.find(person => person.id === draft.beneficiary_id)
  const partner = lang === 'ta'
    ? person?.husband_aliases.find(alias => /[\u0b80-\u0bff]/.test(alias)) ?? person?.husband_name
    : person?.husband_name
  const name = draftName(draft, lang, people) || draft.beneficiary_mention
  const cards = [
    [t.cardName, name && (partner ? name + ' · ' + partner : name), 'beneficiary_id'],
    [t.cardCategory, draft.category && [t[draft.category], age === null ? '' : t.fieldMonth + ' ' + age].filter(Boolean).join(' · '), 'category'],
    [t.cardActivity, draft.activity && t[draft.activity], 'activity'],
    [t.cardNext, draft.next_visit_date && dateText(draft.next_visit_date, lang), 'next_visit_date'],
    [t.cardPlace, draft.next_visit_place && placeLabels[lang][draft.next_visit_place], 'next_visit_place'],
    [t.cardServices, draft.services_given.map(service => t[service]).join(', '), 'services_given'],
    [t.cardDanger, draft.danger_signs.map(danger => t[danger]).join(', '), 'danger_signs'],
  ]
  return <dl className="field-group">
    {cards.map(([label, value, field]) => {
      const score = draft.field_confidence[field!] ?? 0
      const missing = field === 'beneficiary_id' ? !draft.beneficiary_id
        : draft.missing.some(required => required === field || (field === 'category' && required === 'gestation_or_age_months'))
      if (compact && !value && !missing) return null
      const tone = missing ? 'bg-amber-50 border-amber-200' : value && score >= 0.8
        ? 'bg-emerald-50 border-emerald-200' : 'bg-white border-slate-200'
      return <div key={field} className={`field-row px-3 py-3 ${tone}`}>
        <dt className="text-sm font-semibold text-slate-700">{label}</dt>
        <dd className="break-words font-medium">{value || '—'}</dd>
        <p className="text-sm text-slate-600">{missing ? t.needsClarification : value ? t.recognized : t.notProvided}</p>
      </div>
    })}
  </dl>
}
