import type { Beneficiary, Draft, Lang, Service, Danger, Place } from '../api/types'
import type { Event } from '../dialogue/types'
import { activities, categories } from '../dialogue/missing'
import { placeLabels, strings } from '../i18n/strings'
import { BeneficiaryPicker } from './BeneficiaryPicker'

const services: Service[] = ['iron_tablet', 'folic_acid', 'calcium', 'tt_injection', 'bcg', 'opv', 'pentavalent', 'mr_vaccine', 'vitamin_a', 'ors', 'bp_check', 'weight_check', 'tb_medicine']
const dangers: Danger[] = ['bleeding', 'convulsions', 'severe_headache', 'no_fetal_movement', 'newborn_fever']
const copy = {
  en: { title: 'Visit form', register: 'From the register', visit: 'Visit date', apply: 'Review edits', reset: 'Reset edits', cancel: 'Discard draft', missing: 'Needs review', reported: 'Reported in the source transcript' },
  ta: { title: 'வருகைப் படிவம்', register: 'பதிவேட்டிலிருந்து', visit: 'வருகை தேதி', apply: 'திருத்தங்களைச் சரிபார்', reset: 'திருத்தங்களை மீட்டமை', cancel: 'வரைவை நீக்கு', missing: 'சரிபார்க்க வேண்டியவை', reported: 'பேச்சு உரையில் தெரிவித்தவை' },
  hi: { title: 'मुलाक़ात का फ़ॉर्म', register: 'रजिस्टर से', visit: 'मुलाक़ात की तारीख', apply: 'बदलावों की समीक्षा करें', reset: 'बदलाव रीसेट करें', cancel: 'मसौदा हटाएँ', missing: 'जाँच आवश्यक', reported: 'मूल विवरण में बताया गया' },
}
const field = 'block min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3'

export function VisitForm({ draft, lang, people, busy, dirty, dispatch, onDirty }: {
  draft: Draft; lang: Lang; people: Beneficiary[]; busy: boolean; dirty: boolean; dispatch(event: Event): void; onDirty(dirty: boolean): void
}) {
  const t = strings[lang]
  const l = copy[lang]
  const person = people.find(p => p.id === draft.beneficiary_id)
  const sameName = person ? people.filter(p => p.name === person.name) : draft.ambiguous.beneficiary
  const labels = { beneficiary: t.cardName, category: t.cardCategory, activity: t.cardActivity,
    gestation_or_age_months: t.fieldMonth, next_visit_date: t.cardNext }
  return <section className="care-card" aria-label={l.title}>
    <h2 className="section-title">{l.title}</h2>
    {draft.missing.length > 0 && <p role="status">{l.missing} · {draft.missing.map(key => labels[key]).join(' · ')}</p>}
    <BeneficiaryPicker people={people} candidates={sameName} lang={lang} disabled={busy || dirty}
      onPick={beneficiary_id => dispatch({ type: 'EDIT_VISIT', changes: { beneficiary_id } })} />
    <form className="space-y-3" onChange={() => onDirty(true)} onReset={() => onDirty(false)} onSubmit={event => {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      const value = (key: string) => String(form.get(key) ?? '')
      const values = {
        visit_date: value('visit_date'), category: value('category') as Draft['category'] || null,
        activity: value('activity') as Draft['activity'] || null,
        gestation_or_age_months: value('months') ? Number(value('months')) : null,
        next_visit_date: value('next_visit_date') || null,
        next_visit_place: value('next_visit_place') as Place || null,
        services_given: form.getAll('services') as Service[], danger_signs: form.getAll('danger') as Danger[],
      }
      const changes = Object.fromEntries(Object.entries(values).filter(([key, v]) =>
        JSON.stringify(v) !== JSON.stringify(draft[key as keyof Draft])))
      onDirty(false)
      if (Object.keys(changes).length) dispatch({ type: 'EDIT_VISIT', changes })
    }}>
      <fieldset disabled={busy} className="space-y-3">
        <label>{l.visit}<input className={field} type="date" name="visit_date" defaultValue={draft.visit_date} required /></label>
        <label>{t.cardCategory}{draft.field_provenance?.category === 'register' && <span className="helper"> · {l.register}</span>}<select className={field} name="category" defaultValue={draft.category ?? ''}>
          <option value="">—</option>{categories.map(key => <option value={key} key={key}>{t[key]}</option>)}
        </select></label>
        <label>{t.cardActivity}<select className={field} name="activity" defaultValue={draft.activity ?? ''}>
          <option value="">—</option>{activities.map(key => <option value={key} key={key}>{t[key]}</option>)}
        </select></label>
        <label>{t.fieldMonth}<input className={field} type="number" name="months" min={0} max={60} defaultValue={draft.gestation_or_age_months ?? ''} /></label>
        <label>{t.cardNext}<input className={field} type="date" name="next_visit_date" defaultValue={draft.next_visit_date ?? ''} /></label>
        <label>{t.cardPlace}<select className={field} name="next_visit_place" defaultValue={draft.next_visit_place ?? ''}>
          <option value="">—</option>{Object.entries(placeLabels[lang]).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select></label>
        <fieldset><legend>{t.cardServices}</legend>{services.map(key => <label key={key} className="block">
          <input type="checkbox" name="services" value={key} defaultChecked={draft.services_given.includes(key)} /> {t[key]}
        </label>)}</fieldset>
        <fieldset><legend>{t.cardDanger}</legend>{dangers.map(key => <label key={key} className="block">
          <input type="checkbox" name="danger" value={key} defaultChecked={draft.danger_signs.includes(key)} /> {t[key]}
        </label>)}</fieldset>
        <button type="submit" className="action-primary">{l.apply}</button>
        <button type="reset" className="action-secondary">{l.reset}</button>
      </fieldset>
    </form>
    <button type="button" className="action-secondary" disabled={busy}
      onClick={() => dispatch({ type: 'DISCARD_VISIT' })}>{l.cancel}</button>
    <p className="helper">{l.reported}</p><p className="break-words">{draft.source_text}</p>
  </section>
}
