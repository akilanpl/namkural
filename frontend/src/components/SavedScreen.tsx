import type { Snapshot } from '../dialogue/controller'
import { reminderText, summary } from '../i18n/format'
import { strings } from '../i18n/strings'
import { MicButton } from './MicButton'
import { SpeechBubble } from './SpeechBubble'

export function SavedScreen({ snapshot, onMic }: { snapshot: Snapshot; onMic(): void }) {
  const { state, line } = snapshot
  const t = strings[state.lang]
  const draft = state.queue[0]
  const saved = state.results.at(-1)
  return <section className="space-y-4 px-5 py-6 text-center">
    <span aria-hidden="true" className="mx-auto grid size-14 place-items-center rounded-full bg-teal-100 text-2xl text-teal-950">✓</span>
    <SpeechBubble lines={state.lines} line={line} />
    {draft && <p className="text-xl">{summary(draft, state.lang, state.beneficiaries, state.serverToday)}</p>}
    {saved?.followup ? <ul className="rounded-xl bg-white p-3">{saved.followup.reminder_times.map(time =>
      <li key={time}>{reminderText(time, state.lang)}</li>)}</ul>
      : <p>{t.noFollowup}</p>}
    <MicButton label={t.newVisit} onClick={onMic} />
  </section>
}
