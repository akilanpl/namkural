import { InterfaceIcon } from './InterfaceIcon'
import { useEffect, useState } from 'react'
import type { Lang } from '../api/types'
import { acceptsDemoCredentials, demoWorker } from '../config/demoWorker'
import { profileStrings } from '../i18n/profile'
import { strings } from '../i18n/strings'

const languages = [['ta', 'தமிழ்'], ['en', 'English'], ['hi', 'हिन्दी']] as const
const assignments = ['district', 'block', 'locality', 'otherLocalities', 'subCentre', 'phc', 'joined'] as const
const metrics = ['visits', 'beneficiaries', 'completed', 'pending', 'overdue', 'referrals', 'attended', 'referral_pending', 'kit', 'low'] as const
type Summary = Record<typeof metrics[number], number>
type LanguageProps = { lang: Lang; onLang(lang: Lang): void }

function LanguageSelect({ lang, onLang }: LanguageProps) {
  return <label className="worker-language">{profileStrings[lang].language}
    <select value={lang} onChange={event => onLang(event.target.value as Lang)}>
      {languages.map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}
    </select>
  </label>
}

export function DemoLogin({ lang, onLang, onSignIn }: LanguageProps & { onSignIn(): void }) {
  const t = profileStrings[lang]
  const [invalid, setInvalid] = useState(false)
  return <main className="worker-login">
    <section className="worker-login-card">
      <p className="wordmark worker-brand"><InterfaceIcon name="brand" />{strings[lang].appName}</p>
      <h1>{t.welcome}</h1>
      <p className="helper">{t.disclosure}</p>
      <LanguageSelect lang={lang} onLang={onLang} />
      <form onChange={() => setInvalid(false)} onSubmit={event => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        if (acceptsDemoCredentials(String(form.get('workerId')), String(form.get('pin')))) onSignIn()
        else setInvalid(true)
      }}>
        <label>{t.workerId}<input name="workerId" defaultValue={demoWorker.id} required autoComplete="off" /></label>
        <label>{t.pin}<input name="pin" type="password" inputMode="numeric" defaultValue={demoWorker.pin} required autoComplete="off" /></label>
        {invalid && <p role="alert">{t.invalid}</p>}
        <button className="action-primary">{t.signIn}</button>
      </form>
    </section>
  </main>
}

function PrivateField({ label, value, lang, icon }: { label: string; value: string | number; lang: Lang; icon: "age" | "pin" | "phone" }) {
  const [shown, setShown] = useState(false)
  const t = profileStrings[lang]
  const action = shown ? t.hide : t.show
  return <div className="worker-private-row" data-shown={shown}>
    <span className="profile-icon"><InterfaceIcon name={icon} /></span>
    <dt>{label}</dt>
    <dd>{shown ? value : '••••••'}</dd>
    <button type="button" className="action-secondary" aria-label={action + ' ' + label} onClick={() => setShown(!shown)}>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>
        {shown && <path d="m3 3 18 18"/>}
      </svg>{action}
    </button>
  </div>
}

export function WorkerProfile({ lang, onLang, onHome, onSignOut, onWork, onKit }: LanguageProps & {
  onHome(): void; onSignOut(): void; onWork(): void; onKit(): void
}) {
  const t = profileStrings[lang]
  const [summary, setSummary] = useState<Summary | 'error' | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/workspace-summary', { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Workspace summary unavailable')
        return response.json() as Promise<Summary>
      })
      .then(data => { if (!controller.signal.aborted) setSummary(data) })
      .catch(() => { if (!controller.signal.aborted) setSummary('error') })
    return () => controller.abort()
  }, [attempt])

  return <div className="worker-profile">
    <button type="button" className="action-secondary" onClick={onHome}>‹ {t.home}</button>
    <section className="worker-identity">
      <p className="worker-profile-label">{t.profile}</p>
      <div className="worker-nameplate">
        <span className="worker-avatar" aria-hidden="true">{demoWorker.initials[lang]}</span>
        <div><h2>{demoWorker.name[lang]}</h2><p>{t.role}</p></div>
      </div>
      <p className="worker-id">{demoWorker.id}</p>
      <p className="worker-pill">{t.active}</p>
    </section>
    <section className="worker-personal"><h3><span className="profile-icon"><InterfaceIcon name="lock" /></span>{t.personal}</h3><p className="helper">{t.hidden}</p><dl>
      <PrivateField icon="age" label={t.age} value={demoWorker.age} lang={lang} />
      <PrivateField icon="pin" label={t.address} value={demoWorker.address} lang={lang} />
      <PrivateField icon="phone" label={t.phone} value={demoWorker.phone} lang={lang} />
    </dl></section>
    <section><h3>{t.assignment}</h3><dl className="worker-grid">
      {assignments.map(key => <div key={key}><dt>{t[key]}</dt><dd>{demoWorker[key]}</dd></div>)}
    </dl><LanguageSelect lang={lang} onLang={onLang} /></section>
    <section className="worker-summary"><h3>{t.summary}</h3><p className="helper">{t.period}</p>
      {summary === null ? <p role="status">{t.loading}</p> : summary === 'error' ?
        <><p role="alert">{t.error}</p><button type="button" className="action-secondary"
          onClick={() => { setSummary(null); setAttempt(attempt + 1) }}>{t.retry}</button></> :
        <dl className="worker-grid worker-metrics">{metrics.map(key => <div key={key}><dt>{t[key]}</dt><dd>{summary[key]}</dd></div>)}</dl>}
    </section>
    <section><h3>{t.resources}</h3>
      {summary && summary !== 'error' && <p>{!summary.kit ? t.emptyKit : summary.low ? t.stockAttention : t.stockReady}</p>}
      <div className="review-actions"><button type="button" className="action-secondary" onClick={onWork}>{t.openWork}</button>
        <button type="button" className="action-secondary" onClick={onKit}>{t.openKit}</button></div>
    </section>
    <section><h3>{t.support}</h3><p className="helper">{t.fictitious}</p><dl className="worker-grid">
      <div><dt>{t.facilitator}</dt><dd>{demoWorker.facilitator}</dd></div>
      <div><dt>{t.anm}</dt><dd>{demoWorker.anm}</dd></div>
      <div><dt>{t.phc}</dt><dd>{demoWorker.phc}</dd></div>
    </dl></section>
    <button type="button" className="action-secondary" onClick={onSignOut}>{t.signOut}</button>
  </div>
}
