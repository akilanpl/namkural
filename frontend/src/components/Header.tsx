import { demoWorker } from '../config/demoWorker'
import { profileStrings } from '../i18n/profile'
import { useState } from 'react'
import type { Lang } from '../api/types'
import { canChangeVoiceEngine } from '../dialogue/controller'
import type { Snapshot } from '../dialogue/controller'
import { format } from '../i18n/format'
import type { Preference } from '../voice/providerSelector'
import { strings } from '../i18n/strings'

export function Header({ snapshot, onLang, onPreference, onSilence, onProfile }: {
  snapshot: Snapshot; onLang(lang: Lang): void; onPreference(value: Preference): void; onSilence(ms: number): void; onProfile?(): void
}) {
  const { state, health, providers, preference } = snapshot
  const [settings, setSettings] = useState(false)
  const t = strings[state.lang]
  const voiceChoice = preference
  const cloudStt = preference === 'cloud' && health?.keys.sarvam
  const lastStt = health?.sarvam_health?.stt
  const status = lastStt?.failure === 'authentication' ? t.cloudAuthentication
    : lastStt?.failure === 'rate_limited' ? t.cloudRateLimited : t.transcriptionFailed
  const badge = snapshot.processingAudio ? t.transcribing
    : snapshot.listening ? (snapshot.recording || preference === "builtin" ? t.recording : t.openingMic)
    : cloudStt ? lastStt?.ready === false ? status : t.voiceReady : preference === 'builtin' ? t.builtInMode : health ? t.voiceOffline : null
  const enabled = (state.phase === 'idle' || state.phase === 'saved') && !snapshot.speaking
  return <header className="app-header">
    <div className="flex items-center justify-between gap-2">
      <h1 className="wordmark">{t.appName}</h1>
      <div className="worker-header-actions">
      {onProfile && <button type="button" className="worker-account-button" onClick={onProfile}
        disabled={state.phase === 'saving' || state.phase === 'interpreting' || snapshot.extracting || snapshot.speaking || snapshot.careBusy}
        aria-label={profileStrings[state.lang].profile + ': ' + demoWorker.name[state.lang]}>
        <span className="worker-avatar" aria-hidden="true">{demoWorker.initials[state.lang]}</span>
        <span className="worker-header-name">{demoWorker.name[state.lang]}</span>
      </button>}
      <button type="button" aria-expanded={settings} onClick={() => setSettings(!settings)}
        className="rounded-xl border border-teal-900/15 bg-white px-2 text-sm font-semibold">
        <span aria-hidden="true">⚙ </span>{t.settings}
      </button>
      </div>
    </div>
    <div className="mt-3 flex flex-wrap gap-2">
      {([['ta', t.langTa], ['hi', t.langHi], ['en', t.langEn]] as const).map(([lang, label]) =>
        <button key={lang} type="button" disabled={!enabled} aria-pressed={state.lang === lang} onClick={() => onLang(lang)}
          className={`rounded-xl border px-3 font-semibold disabled:opacity-60 ${state.lang === lang ? 'border-teal-800 bg-teal-800 text-white' : 'border-teal-900/15 bg-white'}`}>
          <span aria-hidden="true" className="mr-1">{state.lang === lang ? '●' : '○'}</span>{label}
        </button>)}
    </div>
    {badge && <p className="voice-status">{badge}</p>}
    {providers.llmLabel === 'groq' && <p className="voice-status">{t.groqDisclosure}</p>}
    {settings && <section className="mt-3 rounded-xl border border-teal-900/15 bg-white p-3 text-sm">
      <fieldset disabled={!canChangeVoiceEngine(snapshot)}>
        <legend className="font-semibold">{t.voiceEngine}</legend>
        {(['cloud', 'builtin'] as const).map(value => <label key={value} className="flex min-h-14 items-center gap-2">
          <input type="radio" name="voice-engine" checked={voiceChoice === value} onChange={() => onPreference(value)} />
          {value === 'cloud' ? t.cloudEngine : t.browserFallback}
        </label>)}
      </fieldset>
      {cloudStt && <label className="flex items-center gap-2">
        {t.silenceSetting}
        <select value={snapshot.silenceMs} disabled={!enabled} onChange={event => onSilence(Number(event.target.value))}>
          {[5, 6, 7, 8, 9, 10].map(seconds => <option key={seconds} value={seconds * 1000}>{seconds}</option>)}
        </select>
      </label>}
      {health && !health.keys.sarvam && <p>{t.voiceOffline}</p>}
      {health && !health.keys.groq && <p>{t.groqNotConfigured}</p>}
      <div className="mt-2 space-y-1 text-slate-700">
        <p>{format(t.speechStatus, { engine: cloudStt ? t.saaras : preference === 'builtin' ? t.builtinEngine : t.notConfigured })}</p>
        <p>{format(t.understandingStatus, { engine: providers.llmLabel === 'groq' ? t.groqRules : t.builtinRules })}</p>
        <p>{format(t.repliesStatus, { engine: providers.tts === 'sarvam' && !snapshot.voiceFallback ? t.sarvam : t.builtinEngine })}</p>
      </div>
    </section>}
  </header>
}
