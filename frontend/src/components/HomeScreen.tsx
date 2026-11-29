import type { Snapshot } from '../dialogue/controller'
import { format } from '../i18n/format'
import { strings } from '../i18n/strings'
import { MicButton } from './MicButton'

export function HomeScreen({ snapshot, onMic }: { snapshot: Snapshot; onMic(): void }) {
  const { state, followups } = snapshot
  const t = strings[state.lang]
  return <section className="space-y-6 px-5 py-7">
    <MicButton large disabled={snapshot.careBusy || Boolean(snapshot.care && snapshot.speaking)} label={t.startRecording} onClick={onMic} />
    <div className="grid grid-cols-2 gap-2 text-sm font-semibold">
      {(['due_today', 'overdue'] as const).map((bucket, index) => <p key={bucket} className="rounded-xl border border-teal-900/10 bg-white p-3">
        {format(index ? t.overdue : t.dueToday, { n: followups ? followups.filter(item => item.bucket === bucket).length : '—' })}
      </p>)}
      <p className="col-span-2 rounded-xl border border-teal-900/10 bg-white p-3">{format(t.session, { n: state.results.length })}</p>
    </div>
  </section>
}
