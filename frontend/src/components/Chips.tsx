import { BeneficiaryPicker } from './BeneficiaryPicker'
import { activities, categories } from '../dialogue/missing'
import type { Event, State } from '../dialogue/types'
import { dateText, daysAfter } from '../i18n/format'
import { strings } from '../i18n/strings'

export function Chips({ state, dispatch }: { state: State; dispatch(event: Event): void }) {
  const field = state.asking
  if ((!state.chips && !(state.manualTurns && field === 'beneficiary')) || field === null || field === 'confirm' || !state.queue[0]) return null
  const t = strings[state.lang]
  const draft = state.queue[0]
  let choices: Array<[string, string | number]> = []
  if (field === 'beneficiary') return <BeneficiaryPicker people={state.beneficiaries} candidates={draft.ambiguous.beneficiary}
    lang={state.lang} onPick={value => dispatch({ type: 'TAP_CHOICE', field, value })} />
  switch (field) {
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
  return <div className="flex flex-wrap gap-2">
    {choices.map(([label, value]) => <button key={String(value) + label} type="button"
      className="rounded-xl border border-teal-800/25 bg-white px-3 text-left font-semibold text-teal-950"
      onClick={() => dispatch({ type: 'TAP_CHOICE', field, value })}><span aria-hidden="true">› </span>{label}</button>)}
  </div>
}
