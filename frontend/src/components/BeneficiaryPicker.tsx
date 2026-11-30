import { useState } from 'react'
import type { Beneficiary, Candidate, Lang } from '../api/types'
import { displayName } from '../i18n/format'
import { strings } from '../i18n/strings'

const labels = {
  en: { choose: 'Choose beneficiary', existing: 'Existing register information', spouse: 'Spouse or household', village: 'Village' },
  ta: { choose: 'பயனாளியைத் தேர்வு செய்', existing: 'பதிவேட்டில் உள்ள விவரங்கள்', spouse: 'துணைவர் அல்லது குடும்பம்', village: 'கிராமம்' },
  hi: { choose: 'लाभार्थी चुनें', existing: 'रजिस्टर की मौजूदा जानकारी', spouse: 'जीवनसाथी या परिवार', village: 'गाँव' },
}

const applyLabels = { en: 'Use selected beneficiary', ta: 'தேர்ந்த பயனாளியைப் பயன்படுத்து', hi: 'चुना हुआ लाभार्थी इस्तेमाल करें' }

const normalize = (value: string) => value.normalize('NFC').trim().toLowerCase()

export function BeneficiaryPicker({ people, candidates = [], lang, onPick, disabled }: {
  people: Beneficiary[]; candidates?: Candidate[]; lang: Lang; onPick(id: number): void; disabled?: boolean
}) {
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState('')
  const query = normalize(search)
  const t = strings[lang]
  const pool = candidates.length ? candidates : query.length >= 2 ? people : []
  const options = pool.map(candidate => people.find(person => person.id === candidate.id) ?? { ...candidate, aliases: [], husband_aliases: [] })
    .filter(person => !query || [person.name, person.husband_name, person.village,
      ...person.aliases, ...person.husband_aliases]
      .some(value => value && normalize(value).includes(query)))
  return <div className="grid min-w-0 gap-2">
    <label>{t.searchBeneficiary}<input type="search" disabled={disabled} value={search}
      onChange={event => { setSearch(event.target.value); setSelected('') }} className="block min-h-12 w-full rounded-xl border bg-white px-3" /></label>
    <label>{labels[lang].choose}<select value={selected} disabled={disabled || !options.length}
      className="block min-h-12 w-full rounded-xl border bg-white px-3"
      onChange={event => setSelected(event.target.value)}>
      <option value="">—</option>
      {options.map(person => <option key={person.id} value={person.id}>
        {[displayName(person, lang), person.husband_name, person.village, t[person.category]].filter(Boolean).join(' · ')}
      </option>)}
    </select></label>
    {options.length > 0 && <button type="button" className="action-secondary" disabled={disabled || !options.some(p => String(p.id) === selected)}
      onClick={() => onPick(Number(selected))}>{applyLabels[lang]}</button>}
  </div>
}

export function BeneficiaryDetails({ person, lang }: { person: Beneficiary; lang: Lang }) {
  const t = strings[lang]
  const l = labels[lang]
  return <section aria-label={l.existing} className="rounded-xl border border-teal-800/20 bg-white p-3">
    <h3 className="font-semibold">{l.existing}</h3>
    <dl>
      <dt>{t.cardName}</dt><dd>{displayName(person, lang)}</dd>
      <dt>{l.spouse}</dt><dd>{person.husband_name ?? '—'}</dd>
      <dt>{l.village}</dt><dd>{person.village ?? '—'}</dd>
      <dt>{t.cardCategory}</dt><dd>{t[person.category]}</dd>
      {person.gestation_or_age_months !== null && <><dt>{t.fieldMonth}</dt><dd>{person.gestation_or_age_months}</dd></>}
    </dl>
  </section>
}
