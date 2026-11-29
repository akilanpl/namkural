import { useState } from 'react'
import type { Lang } from '../api/types'
import type { Snapshot } from '../dialogue/controller'
import { format } from '../i18n/format'
import type { Preference } from '../voice/providerSelector'
import { strings } from '../i18n/strings'

export function Header({ snapshot, onLang, onPreference }: {
  snapshot: Snapshot; onLang(lang: Lang): void; onPreference(value: Preference): void
}) {
  const { state, health, providers, preference } = snapshot
  const [settings, setSettings] = useState(false)
  const t = strings[state.lang]
  const voiceChoice = health?.keys.sarvam ? preference : 'builtin'
  const badge = providers.stt === 'sarvam'
    ? health?.keys.groq ? t.cloudActive : format(t.speechStatus, { engine: t.saaras })
    : health && !health.keys.sarvam && !health.keys.groq ? t.builtInMode : null
  const enabled = state.phase === 'idle' || state.phase === 'saved'
  return <header className="border-b border-teal-900/10 px-5 pt-6 pb-4">
    <div className="flex items-center justify-between gap-2">
      <h1 className="text-2xl font-bold tracking-tight text-teal-950">{t.appName}</h1>
      <button type="button" aria-expanded={settings} onClick={() => setSettings(!settings)}
        className="rounded-xl border border-teal-900/15 bg-white px-2 text-sm font-semibold">
        <span aria-hidden="true">⚙ </span>{t.settings}
      </button>
    </div>
    <div className="mt-3 flex flex-wrap gap-2">
      {([['ta', t.langTa], ['hi', t.langHi], ['en', t.langEn]] as const).map(([lang, label]) =>
        <button key={lang} type="button" disabled={!enabled} aria-pressed={state.lang === lang} onClick={() => onLang(lang)}
          className={`rounded-xl border px-3 font-semibold disabled:opacity-60 ${state.lang === lang ? 'border-teal-800 bg-teal-800 text-white' : 'border-teal-900/15 bg-white'}`}>
          <span aria-hidden="true" className="mr-1">{state.lang === lang ? '●' : '○'}</span>{label}
        </button>)}
    </div>
    {badge && <p className="mt-3 rounded-xl bg-teal-950/5 px-3 py-2 text-sm text-teal-950">{badge}</p>}
    {settings && <section className="mt-3 rounded-xl border border-teal-900/15 bg-white p-3 text-sm">
      <fieldset disabled={!health?.keys.sarvam}>
        <legend className="font-semibold">{t.voiceEngine}</legend>
        {(['cloud', 'builtin'] as const).map(value => <label key={value} className="flex min-h-14 items-center gap-2">
          <input type="radio" name="voice-engine" checked={voiceChoice === value} onChange={() => onPreference(value)} />
          {value === 'cloud' ? t.cloudEngine : t.builtinEngine}
        </label>)}
      </fieldset>
      {!health?.keys.sarvam && <p>{t.notConfigured}</p>}
      <div className="mt-2 space-y-1 text-slate-700">
        <p>{format(t.speechStatus, { engine: providers.stt === 'sarvam' ? t.saaras : t.builtinEngine })}</p>
        <p>{format(t.understandingStatus, { engine: providers.llmLabel === 'groq' ? t.groqRules : t.builtinRules })}</p>
        <p>{format(t.repliesStatus, { engine: providers.tts === 'sarvam' ? t.sarvam : t.builtinEngine })}</p>
      </div>
    </section>}
  </header>
}
