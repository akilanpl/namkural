import type { Health, Lang } from '../api/types'
import type { State } from '../dialogue/types'
import { strings } from '../i18n/strings'

export function Header({ state, health, onLang }: { state: State; health: Health | null; onLang(lang: Lang): void }) {
  const t = strings[state.lang]
  const enabled = state.phase === 'idle' || state.phase === 'saved'
  return <header className="border-b border-teal-900/10 px-5 pt-6 pb-4">
    <h1 className="text-2xl font-bold tracking-tight text-teal-950">{t.appName}</h1>
    <div className="mt-3 flex flex-wrap gap-2">
      {([['ta', t.langTa], ['hi', t.langHi], ['en', t.langEn]] as const).map(([lang, label]) =>
        <button key={lang} type="button" disabled={!enabled} aria-pressed={state.lang === lang} onClick={() => onLang(lang)}
          className={`rounded-xl border px-3 font-semibold disabled:opacity-60 ${state.lang === lang ? 'border-teal-800 bg-teal-800 text-white' : 'border-teal-900/15 bg-white'}`}>
          <span aria-hidden="true" className="mr-1">{state.lang === lang ? '●' : '○'}</span>{label}
        </button>)}
    </div>
    {health && !health.keys.sarvam && !health.keys.groq &&
      <p className="mt-3 rounded-xl bg-teal-950/5 px-3 py-2 text-sm text-teal-950">{t.builtInMode}</p>}
  </header>
}
