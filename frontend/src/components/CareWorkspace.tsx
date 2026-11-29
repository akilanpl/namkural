import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from '../api/client'
import { actionKey, careApi } from '../api/care'
import type { CareAction, CareDraft, KitItem, Movement, Programme, Referral, ReferralStatus, Source } from '../api/care'
import type { Beneficiary, FollowupItem, Lang, Place } from '../api/types'
import { careStrings } from '../i18n/care'
import { dateText, displayName } from '../i18n/format'
import { placeLabels, strings } from '../i18n/strings'
import { CarePanel } from './CarePanel'

const buckets = ['overdue', 'due_today', 'upcoming', 'done', 'cancelled'] as const
const programmes = ['maternal', 'child', 'immunisation', 'tb', 'ncd', 'general', 'referral', 'kit'] as const
const facilities = Object.keys(placeLabels.en) as Place[]
const sources = ['worker_observed', 'beneficiary_reported', 'clinician_reported'] as const
const stockKinds = ['received', 'issued', 'adjusted', 'discarded'] as const
const statuses = ['attended', 'not_attended', 'cancelled', 'unknown', 'pending'] as const
const button = 'action-secondary'
const field = 'care-field'
const card = 'care-card'

function values(event: FormEvent<HTMLFormElement>) {
  event.preventDefault()
  const form = new FormData(event.currentTarget)
  return (key: string) => (form.get(key)?.toString().trim() || null)
}

export function CareWorkspace({ mode, lang, people, today, onSaved }: {
  mode: 'timeline' | 'kit'; lang: Lang; people: Beneficiary[]; today: string; onSaved(): void
}) {
  const t = careStrings[lang]
  const [tasks, setTasks] = useState<FollowupItem[] | null>(null)
  const [referrals, setReferrals] = useState<Referral[]>([])
  const [items, setItems] = useState<KitItem[] | null>(null)
  const [history, setHistory] = useState<{ id: number; rows: Movement[] } | null>(null)
  const [programme, setProgramme] = useState<Programme | ''>('')
  const [search, setSearch] = useState('')
  const [person, setPerson] = useState<Beneficiary | null>(null)
  const [draft, setDraft] = useState<CareDraft | null>(null)
  const [message, setMessage] = useState<'error' | 'saved' | 'insufficient' | null>(null)
  const [saving, setSaving] = useState(false)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    let active = true
    if (mode === 'kit') {
      void careApi.kit().then(rows => { if (active) setItems(rows) })
        .catch(() => { if (active) setMessage('error') })
    } else {
      void Promise.all([api.timeline(), careApi.referrals()]).then(([tasks, referrals]) => {
        if (active) { setTasks(tasks); setReferrals(referrals) }
      }).catch(() => { if (active) setMessage('error') })
    }
    return () => { active = false }
  }, [mode, revision])

  function review(action: Omit<CareAction, 'idempotency_key'>, subject?: string) {
    setMessage(null)
    setDraft({ action: { ...action, idempotency_key: actionKey() }, field: null, choices: [], subject })
  }

  async function save() {
    if (!draft || saving) return
    setSaving(true)
    try {
      await careApi.save(draft.action)
      setDraft(null)
      setMessage('saved')
      setHistory(null)
      setRevision(value => value + 1)
      onSaved()
    } catch (error) {
      setMessage(error instanceof Error && error.message === 'insufficient_stock' ? 'insufficient' : 'error')
    } finally { setSaving(false) }
  }

  const date = (iso: string) => dateText(iso, lang)
  const who = (name: string, spouse: string | null | undefined) => [name, spouse].filter(Boolean).join(' · ')
  const normalizedSearch = search.normalize('NFC').trim().toLowerCase()
  const matches = normalizedSearch.length >= 2 ? people.filter(p => [p.name, ...p.aliases]
    .some(alias => alias.normalize('NFC').toLowerCase().includes(normalizedSearch))).slice(0, 8) : []

  const [view, setView] = useState<'work' | 'referrals'>('work')
  return <section className="care-workspace">
    <h2>{mode === 'kit' ? t.kitTitle : view === 'referrals' ? t.referrals : t.title}</h2>
    {mode === 'timeline' && !draft && <div className="care-switch">
      <button type="button" className={button} aria-pressed={view === 'work'} onClick={() => setView('work')}>{t.title}</button>
      <button type="button" className={button} aria-pressed={view === 'referrals'} onClick={() => setView('referrals')}>{t.referrals}</button>
    </div>}
    {message && <p role="status">{t[message]}</p>}
    {draft ? <CarePanel draft={draft} lang={lang} busy={saving}
      onAnswer={answer => { if (answer.approved) void save() }} onClose={() => setDraft(null)} /> : mode === 'timeline' ? <>
      {view === "work" && <><label className="care-filter">{t.programme}
        <select className={field} value={programme} onChange={event => setProgramme(event.target.value as Programme | '')}>
          <option value="">{t.all}</option>
          {programmes.map(value => <option key={value} value={value}>{t[value]}</option>)}
        </select>
      </label>
      {tasks === null ? <p>{message === 'error' ? t.error : t.loading}</p> : buckets.map(bucket => {
        const rows = tasks.filter(task => task.bucket === bucket && (!programme || task.programme === programme))
        return <section key={bucket} className="timeline-group" aria-label={t[bucket]}>
          <h3>{t[bucket]} <span>{rows.length}</span></h3>
          {!rows.length && <p className="text-sm text-slate-600">{t.empty}</p>}
          {rows.map(task => <article key={task.id} data-bucket={bucket} className={card}>
            <p className="font-semibold">{who(task.beneficiary_name, task.husband_name)}</p>
            <p>{[strings[lang][task.activity], task.place && placeLabels[lang][task.place], date(task.due_date)].filter(Boolean).join(' · ')}</p>
            <p className="text-sm text-slate-600">{[task.programme && t[task.programme], task.status === 'open' ? t.pending : t[task.status]].filter(Boolean).join(' · ')}</p>
            {task.referral_id && referrals.some(referral => referral.id === task.referral_id) && <details>
              <summary className="min-h-12 py-3">{t.referral}</summary>
              {referrals.filter(referral => referral.id === task.referral_id).map(referral => <p key={referral.id}>
                {[t[referral.status], referral.clinician, t[referral.source]].filter(Boolean).join(' · ')}
              </p>)}
            </details>}
            {task.status === 'open' && <>
              <button type="button" className="action-primary" onClick={() => review({ kind: 'followup_complete', id: task.id }, task.beneficiary_name)}>{t.followup_complete}</button>
              <details>
              <summary className="min-h-12 py-3">{t.review}</summary>
              <div className="flex flex-wrap gap-2">
                <button className={button} onClick={() => review({ kind: 'followup_cancel', id: task.id }, task.beneficiary_name)}>{t.followup_cancel}</button>
              </div>
              <form className="mt-2 space-y-2" onSubmit={event => {
                const read = values(event)
                review({ kind: 'followup_reschedule', id: task.id, due: read('due') }, task.beneficiary_name)
              }}>
                <label>{t.date}<input className={field} type="date" name="due" min={today} required /></label>
                <button className={button}>{t.followup_reschedule}</button>
              </form>
            </details></>}
          </article>)}
        </section>
      })}
      </>}
      {view === "referrals" && <section className="care-records">
        <details className={card}>
          <summary className="min-h-12 py-3">{t.addReferral}</summary>
          <label>{t.search}<input className={field} type="search" value={search} onChange={event => { setSearch(event.target.value); setPerson(null) }} /></label>
          {matches.map(p => <button key={p.id} type="button" className={button}
            aria-pressed={person?.id === p.id} onClick={() => setPerson(p)}>{who(displayName(p, lang), p.husband_name)}</button>)}
          {person && <form className="space-y-2" onSubmit={event => {
            const read = values(event)
            review({ kind: 'referral_create', beneficiary_id: person.id, place: read('place') as Place,
              due: read('due'), clinician: read('clinician'), source: read('source') as Source, note: read('note') },
            who(displayName(person, lang), person.husband_name))
          }}>
            <label>{t.facility}<select className={field} name="place" required><option value="">{t.choose}</option>
              {facilities.map(place => <option key={place} value={place}>{placeLabels[lang][place]}</option>)}</select></label>
            <label>{t.expected}<input className={field} type="date" name="due" min={today} /></label>
            <label>{t.clinician}<input className={field} name="clinician" maxLength={100} /></label>
            <label>{t.source}<select className={field} name="source">{sources.map(source => <option key={source} value={source}>{t[source]}</option>)}</select></label>
            <label>{t.note}<input className={field} name="note" maxLength={250} /></label>
            <button className={button}>{t.review}</button>
          </form>}
        </details>
        {tasks === null && !message && <p role="status">{t.loading}</p>}
        {tasks !== null && !referrals.length && <p className="helper">{t.empty}</p>}
        {referrals.map(referral => <article key={referral.id} className={card}>
          <p className="font-semibold">{who(referral.beneficiary_name, referral.husband_name)} · {placeLabels[lang][referral.destination]}</p>
          <p>{[date(referral.referred_on), t[referral.status], (referral.scheduled_on || referral.expected_on) && date((referral.scheduled_on || referral.expected_on)!)].filter(Boolean).join(' · ')}</p>
          <p className="text-sm">{[t[referral.source], referral.clinician, referral.attendance_source && t[referral.attendance_source]].filter(Boolean).join(' · ')}</p>
          {referral.note && <p className="break-words">{referral.note}</p>}
          {referral.status !== 'cancelled' && <details>
            <summary className="min-h-12 py-3">{t.referral_status}</summary>
            <form className="space-y-2" onSubmit={event => {
              const read = values(event)
              review({ kind: 'referral_status', id: referral.id, status: read('status') as ReferralStatus,
                source: read('source') as Source }, who(referral.beneficiary_name, referral.husband_name))
            }}>
              <label>{t.referral_status}<select name="status" className={field} required><option value="">{t.choose}</option>
                {statuses.map(status => <option key={status} value={status}>{t[status]}</option>)}</select></label>
              <label>{t.source}<select className={field} name="source">{sources.map(source => <option key={source} value={source}>{t[source]}</option>)}</select></label>
              <button className={button}>{t.review}</button>
            </form>
          </details>}
        </article>)}
      </section>}
    </> : <>
      <details className={card}>
        <summary className="min-h-12 py-3 font-semibold">{t.kit_item}</summary>
        <form className="space-y-2" onSubmit={event => {
          const read = values(event)
          const threshold = read('threshold')
          review({ kind: 'kit_item', name: read('name'), unit: read('unit'), batch: read('batch'),
            expires_on: read('expires'), threshold: threshold === null ? null : Number(threshold) })
        }}>
          <label>{t.name}<input className={field} name="name" maxLength={100} required /></label>
          <label>{t.unit}<input className={field} name="unit" maxLength={100} required /></label>
          <label>{t.threshold}<input className={field} name="threshold" type="number" min="0" max="1000000" /></label>
          <label>{t.batch}<input className={field} name="batch" maxLength={100} /></label>
          <label>{t.expires}<input className={field} type="date" name="expires" /></label>
          <button className={button}>{t.review}</button>
        </form>
      </details>
      {!items?.length && <p>{items ? t.empty : message === 'error' ? t.error : t.loading}</p>}
      {items?.map(item => <article className={card} key={item.id}>
        <p className="font-semibold">{item.name} · {item.balance} {item.unit}</p>
        {item.low && <p className="font-semibold text-amber-900">{t.low}</p>}
        {item.batch && <p>{t.batch} {item.batch}</p>}
        {item.expires_on && <p>{t.expires} {date(item.expires_on)}</p>}
        <details>
          <summary className="min-h-12 py-3">{t.review}</summary>
          <form className="space-y-2" onSubmit={event => {
            const read = values(event)
            review({ kind: read('kind') as typeof stockKinds[number], id: item.id,
              quantity: Number(read('quantity')), note: read('note') }, item.name + ' · ' + item.unit)
          }}>
            <label>{t.item}<select className={field} name="kind">{stockKinds.map(kind => <option key={kind} value={kind}>{t[kind]}</option>)}</select></label>
            <label>{t.quantity}<input className={field} type="number" name="quantity" required min="-1000000" max="1000000" /></label>
            <label>{t.note}<input className={field} name="note" maxLength={250} /></label>
            <button className={button}>{t.review}</button>
          </form>
        </details>
        <button className={button} onClick={() => void careApi.movements(item.id)
          .then(rows => setHistory({ id: item.id, rows })).catch(() => setMessage('error'))}>{t.history}</button>
        {history?.id === item.id && <ul>{history.rows.map(row => <li key={row.id}>{date(row.moved_on)} · {t[row.kind]} · {row.quantity} {item.unit}{row.note && ' · ' + row.note}</li>)}</ul>}
      </article>)}
    </>}
  </section>
}
