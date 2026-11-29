import type { Snapshot } from '../dialogue/controller'
import { format } from '../i18n/format'
import { strings } from '../i18n/strings'
import { MicButton } from './MicButton'

export function HomeScreen({ snapshot, onMic }: { snapshot: Snapshot; onMic(): void }) {
  const { state, followups } = snapshot
  const t = strings[state.lang]
  return <section className="home-layout">
    <div className="voice-hero"><h2>{t.greeting}</h2><p>{t.homePrompt}</p>
    <MicButton large disabled={snapshot.careBusy || Boolean(snapshot.care && snapshot.speaking)} label={t.startRecording} onClick={onMic} />
    <p className="helper">{t.voiceHint}</p></div>
    <aside className="home-work"><h2>{t.workOverview}</h2>
    <div className="work-counts">
      {(['due_today', 'overdue'] as const).map((bucket, index) => <p key={bucket} className="rounded-xl border border-teal-900/10 bg-white p-3">
        {format(index ? t.overdue : t.dueToday, { n: followups ? followups.filter(item => item.bucket === bucket).length : '—' })}
      </p>)}
      {state.results.length > 0 && <p className="col-span-2 rounded-xl border border-teal-900/10 bg-white p-3">{format(t.session, { n: state.results.length })}</p>}
    </div>
    {followups?.length === 0 && <p className="helper">{t.noPendingWork}</p>}</aside>
  </section>
}
