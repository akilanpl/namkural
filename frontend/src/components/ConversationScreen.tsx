import type { Snapshot } from '../dialogue/controller'
import type { Event } from '../dialogue/types'
import { format } from '../i18n/format'
import { strings } from '../i18n/strings'
import { Chips } from './Chips'
import { DangerBanner } from './DangerBanner'
import { FieldCards } from './FieldCards'
import { RecordingControls } from './RecordingControls'
import { SpeechBubble } from './SpeechBubble'
import { TranscriptReview } from './TranscriptReview'
import { Waveform } from './Waveform'

export function ConversationScreen({ snapshot, dispatch, onMic, onFinish, onCancel }: { snapshot: Snapshot; dispatch(event: Event): void; onMic(): void; onFinish(): void; onCancel(): void }) {
  const { state, listening, processingAudio, speaking, extracting, line, level } = snapshot
  const t = strings[state.lang]
  const draft = state.queue[0]
  const busy = extracting || state.phase === 'interpreting' || state.phase === 'saving'
  const controlsBusy = listening || processingAudio || speaking || busy
  return <section className="space-y-4 px-5 py-5">
    {state.total > 1 && <p className="text-right font-semibold tabular-nums text-teal-950">{format(t.progress, { i: state.position, n: state.total })}</p>}
    {extracting && <p role="status">{t.extracting}</p>}
    <SpeechBubble lines={state.lines.length ? state.lines : busy && !extracting ? [t.thinking] : []} line={line} />
    <TranscriptReview snapshot={snapshot} dispatch={dispatch} />
    {draft && <>
      <h2 className="section-title">{t.understandingTitle}</h2>
      <DangerBanner signs={draft.danger_signs} lang={state.lang} />
      <FieldCards draft={draft} lang={state.lang} people={state.beneficiaries} />
    </>}
    {state.interim && <p className="helper break-words">{t.interimLabel} · {state.interim}</p>}
    {snapshot.groqFallback && <p role="status" className="text-sm text-slate-600">{t.groqFallbackRules}</p>}
    {!controlsBusy && <Chips state={state} dispatch={dispatch} />}
    {!controlsBusy && state.phase === 'confirming' && <div className="grid grid-cols-2 gap-2">
      <button type="button" onClick={() => dispatch({ type: 'TAP_YES' })} className="rounded-xl bg-[#0F766E] px-3 text-lg font-bold text-white">
        <span aria-hidden="true">✓ </span>{t.yes}
      </button>
      <button type="button" onClick={() => dispatch({ type: 'TAP_NO' })} className="rounded-xl border border-teal-800/25 bg-white px-3 text-lg font-bold text-teal-950">
        <span aria-hidden="true">× </span>{t.no}
      </button>
    </div>}
    {listening && <Waveform level={level} />}
    <RecordingControls snapshot={snapshot} onMic={onMic} onFinish={onFinish} onCancel={onCancel} />
  </section>
}
