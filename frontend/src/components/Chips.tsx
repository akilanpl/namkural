import { useState } from 'react'
import { activities, categories } from '../dialogue/missing'
import type { Event, State } from '../dialogue/types'
import { dateText, daysAfter, displayName } from '../i18n/format'
import { strings } from '../i18n/strings'

export function Chips({ state, dispatch }: { state: State; dispatch(event: Event): void }) {
  const [search, setSearch] = useState('')
  const field = state.asking
  if ((!state.chips && !(state.manualTurns && field === 'beneficiary')) || field === null || field === 'confirm' || !state.queue[0]) return null
  const t = strings[state.lang]
  const draft = state.queue[0]
  let choices: Array<[string, string | number]> = []
  const query = search.normalize('NFC').trim().toLowerCase()
  const searchRegister = field === 'beneficiary' && !draft.ambiguous.beneficiary?.length
  switch (field) {
    case 'beneficiary':
      choices = (draft.ambiguous.beneficiary ?? (query.length >= 2 ? state.beneficiaries.filter(person =>
        [person.name, ...person.aliases].some(alias => alias.normalize('NFC').toLowerCase().includes(query))).slice(0, 8) : [])).map(person => {
        const full = state.beneficiaries.find(item => item.id === person.id)
        return [[full ? displayName(full, state.lang) : person.name, person.husband_name ?? person.village].filter(Boolean).join(' · '), person.id]
      })
      break
    case 'category': choices = categories.map(category => [t[category], category]); break
    case 'activity': choices = activities.map(activity => [t[activity], activity]); break
    case 'gestation_or_age_months': choices = Array.from({ length: 10 }, (_, i) => [String(i + 1), i + 1]); break
    case 'correction_field': choices = [[t.fieldName, 'beneficiary'], [t.fieldMonth, 'gestation_or_age_months'],
      [t.fieldActivity, 'activity'], [t.fieldDate, 'next_visit_date']]; break
    case 'next_visit_date':
      if (state.serverToday) {
        const dates = Array.from({ length: 7 }, (_, i) => daysAfter(state.serverToday, i + 1))
        choices = [[t.tomorrow, dates[0]], ...dates.map(date => [dateText(date, state.lang), date] as [string, string]),
          [t.nextWeek, dates[6]]]
      }
      break
  }
  return <div className={field === "beneficiary" ? "beneficiary-options" : "flex flex-wrap gap-2"}>
    {searchRegister && <input type="search" aria-label={t.searchBeneficiary} placeholder={t.searchBeneficiary}
      className="w-full rounded-xl border border-slate-300 px-3" value={search} onChange={event => setSearch(event.target.value)} />}
    {choices.map(([label, value]) => <button key={String(value) + label} type="button"
      className="rounded-xl border border-teal-800/25 bg-white px-3 text-left font-semibold text-teal-950"
      onClick={() => dispatch({ type: 'TAP_CHOICE', field, value })}><span aria-hidden="true">› </span>{label}</button>)}
  </div>
}
