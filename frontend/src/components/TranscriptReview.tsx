import type { Snapshot } from '../dialogue/controller'
import type { Event } from '../dialogue/types'
import { strings } from '../i18n/strings'

export function TranscriptReview({ snapshot, dispatch }: { snapshot: Snapshot; dispatch(event: Event): void }) {
  const { state, listening, processingAudio, extracting, speaking } = snapshot
  const draft = state.queue[0]
  const original = state.originalTranscript ?? draft?.source_text ?? state.heard
  if (!state.manualTurns || !original || ['saving', 'saved'].includes(state.phase)) return null
  const t = strings[state.lang]
  return <section className="mx-5 mb-4 space-y-2 text-sm">
    {(state.originalTranscript || !draft) && <p className="break-words">{t.originalTranscript}: {original}</p>}
    {!(listening || processingAudio || extracting || speaking) && <details key={draft?.source_text ?? original}>
      <summary>{t.editTranscript}</summary>
      <form onSubmit={event => {
        event.preventDefault()
        const text = new FormData(event.currentTarget).get('transcript')
        if (typeof text === 'string' && text.trim()) dispatch({ type: 'CORRECT_TRANSCRIPT', text })
      }} className="space-y-2">
        <textarea name="transcript" aria-label={t.correctedTranscript}
          defaultValue={state.correctedTranscript ?? original}
          maxLength={2000} className="w-full rounded-xl border border-slate-300 p-2" />
        <button className="rounded-xl bg-teal-800 px-3 font-semibold text-white">{t.send}</button>
      </form>
    </details>}
  </section>
}
