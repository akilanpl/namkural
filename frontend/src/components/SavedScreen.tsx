import type { Snapshot } from '../dialogue/controller'
import { dateText, reminderText, summary } from '../i18n/format'
import { strings } from '../i18n/strings'
import { MicButton } from './MicButton'
import { SpeechBubble } from './SpeechBubble'

export function SavedScreen({ snapshot, onMic, onWork }: { snapshot: Snapshot; onMic(): void; onWork(): void }) {
  const { state, line } = snapshot
  const t = strings[state.lang]
  const draft = state.queue[0]
  const saved = state.results.at(-1)
  return <section className="saved-panel">
    <span aria-hidden="true" className="mx-auto grid size-14 place-items-center rounded-full bg-teal-100 text-2xl text-teal-950">✓</span>
    <h2 role="status">{t.savedHeading}</h2>
    {saved && <p className="helper">{dateText(saved.visit.visit_date, state.lang)}</p>}
    <SpeechBubble lines={state.lines} line={line} />
    {draft && <p className="text-xl">{summary(draft, state.lang, state.beneficiaries, state.serverToday)}</p>}
    {saved?.followup?.reminder_times.length ? <div className="saved-reminders"><h3>{t.remindersHeading}</h3><ul>{saved.followup.reminder_times.map(time =>
      <li key={time}>{reminderText(time, state.lang)}</li>)}</ul></div>
      : <p>{t.noFollowup}</p>}
    <MicButton label={t.newVisit} onClick={onMic} />
    <button type="button" className="action-secondary" onClick={onWork}>{t.viewWork}</button>
  </section>
}
