import { useState } from 'react'
import type { Lang } from '../api/types'
import type { Event, State } from '../dialogue/types'
import { demos, strings } from '../i18n/strings'

export function DemoDrawer({ state, dispatch, busy }: { busy: boolean; state: State; dispatch(event: Event): void }) {
  const t = strings[state.lang]
  const [text, setText] = useState('')
  const disabled = busy || state.phase === 'saving' || state.phase === 'interpreting'
  const submit = (transcript: string, lang: Lang) => dispatch({ type: 'DEMO_UTTERANCE', text: transcript, lang })
  return <section className="mx-5 mb-5 rounded-2xl border border-teal-900/15 bg-white">
    <button type="button" aria-expanded={state.demoOpen} onClick={() => dispatch({ type: 'TOGGLE_DEMO' })}
      className="flex w-full items-center justify-between px-4 font-semibold text-teal-950">
      {t.demo}<span aria-hidden="true">{state.demoOpen ? '−' : '+'}</span>
    </button>
    {state.demoOpen && <div className="space-y-3 border-t border-teal-900/10 p-4">
      {(['ta', 'hi', 'en'] as const).map(lang => <button type="button" key={lang} disabled={disabled}
        onClick={() => submit(demos[lang], lang)} className="block w-full rounded-xl bg-teal-50 px-3 py-2 text-left text-teal-950 disabled:opacity-50">
        <span aria-hidden="true">▷ </span>{demos[lang]}
      </button>)}
      <form onSubmit={event => { event.preventDefault(); if (!disabled && text.trim()) { submit(text, state.lang); setText('') } }} className="flex flex-wrap gap-2">
        <input maxLength={2000} value={text} onChange={event => setText(event.target.value)} aria-label={t.simulate}
          placeholder={t.simulate} className="min-h-14 min-w-0 flex-1 rounded-xl border border-slate-300 px-3" />
        <button disabled={disabled || !text.trim()} className="rounded-xl bg-[#0F766E] px-3 font-semibold text-white disabled:opacity-50">
          <span aria-hidden="true">➜ </span>{t.send}
        </button>
      </form>
    </div>}
  </section>
}
