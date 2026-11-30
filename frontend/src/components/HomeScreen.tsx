import { demoWorker } from '../config/demoWorker'
import type { Snapshot } from '../dialogue/controller'
import { dateText, format } from '../i18n/format'
import { strings } from '../i18n/strings'
import { careStrings } from '../i18n/care'
import { InterfaceIcon } from './InterfaceIcon'
import { MicButton } from './MicButton'

export function HomeScreen({ snapshot, onMic, onWork, onKit }: {
  snapshot: Snapshot; onMic(): void; onWork?(): void; onKit?(): void
}) {
  const { state, followups } = snapshot
  const t = strings[state.lang]
  const care = careStrings[state.lang]
  return <section className="home-layout">
    <header className="home-greeting">
      <h2>{format(t.workerGreeting, { name: demoWorker.name[state.lang] })}</h2>
      {state.serverToday && <time dateTime={state.serverToday}>{dateText(state.serverToday, state.lang)}</time>}
    </header>
    <div className="voice-hero">
      <MicButton large disabled={snapshot.careBusy || Boolean(snapshot.care && snapshot.speaking)} label={t.startRecording} onClick={onMic} />
      <p className="helper">{t.voiceHint}</p>
    </div>
    <aside className="home-work">
      <h2>{t.workOverview}</h2>
      <dl className="work-counts">
        {(['due_today', 'overdue'] as const).map(bucket => <div key={bucket} data-bucket={bucket}>
          <dt>{bucket === 'overdue' ? t.overdueCount : t.todayCount}</dt>
          <dd>{followups ? followups.filter(item => item.bucket === bucket).length : '—'}</dd>
        </div>)}
      </dl>
      {state.results.length > 0 && <p className="helper">{format(t.session, { n: state.results.length })}</p>}
      {followups?.length === 0 && <p className="helper">{t.noPendingWork}</p>}
      <div className="home-shortcuts">
        {onWork && <button type="button" className="action-secondary" onClick={onWork}><InterfaceIcon name="work" />{care.title}</button>}
        {onKit && <button type="button" className="action-secondary" onClick={onKit}><InterfaceIcon name="kit" />{care.kitTitle}</button>}
      </div>
    </aside>
  </section>
}
