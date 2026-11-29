import type { CareDraft } from '../api/care'
import type { Lang } from '../api/types'
import { careStrings, careSummary } from '../i18n/care'

export type CareAnswer = { text?: string; choice?: number; approved?: boolean }
const button = 'min-h-12 rounded-xl border border-teal-800/20 px-3 font-semibold text-teal-950 disabled:opacity-50'

export function CarePanel({ draft, lang, busy, onAnswer, onClose }: {
  draft: CareDraft; lang: Lang; busy: boolean; onAnswer(answer: CareAnswer): void; onClose(): void
}) {
  const t = careStrings[lang]
  const close = <button type="button" disabled={busy} onClick={onClose} className={button}>{t.cancel}</button>
  return <section aria-label={t.review} className="space-y-3 rounded-2xl border border-teal-800/20 bg-teal-50 p-4">
    <p className="font-semibold">{careSummary(draft, lang)}</p>
    {draft.action.note && <p className="break-words">{draft.action.note}</p>}
    {draft.field ? <>
      <p>{draft.field === 'task' && !draft.choices.length ? t.noTask : t[draft.field]}</p>
      <div className="flex flex-wrap gap-2">{draft.choices.map(option => <button key={option.id} type="button"
        className={button} disabled={busy} onClick={() => onAnswer({ choice: option.id })}>{option.label}</button>)}</div>
      {(draft.field !== 'task' || draft.choices.length > 0) && <form className="flex flex-wrap gap-2" onSubmit={event => {
        event.preventDefault()
        const text = new FormData(event.currentTarget).get('answer')?.toString().trim()
        if (text) { onAnswer({ text }); event.currentTarget.reset() }
      }}>
        <input name="answer" maxLength={250} required aria-label={t[draft.field]}
          className="min-h-12 min-w-0 flex-1 rounded-xl border border-slate-300 p-2" />
        <button disabled={busy} className={button}>{t.choose}</button>
      </form>}
      {close}
    </> : <div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={() => onAnswer({ approved: true })}
      className="min-h-12 rounded-xl bg-teal-800 px-4 font-semibold text-white disabled:opacity-50">{t.confirm}</button>{close}</div>}
  </section>
}
