import type { Snapshot } from '../dialogue/controller'
import type { Event } from '../dialogue/types'
import { format } from '../i18n/format'
import { strings } from '../i18n/strings'
import { Chips } from './Chips'
import { DangerBanner } from './DangerBanner'
import { FieldCards } from './FieldCards'
import { MicButton } from './MicButton'
import { SpeechBubble } from './SpeechBubble'
import { Waveform } from './Waveform'

export function ConversationScreen({ snapshot, dispatch, onMic }: { snapshot: Snapshot; dispatch(event: Event): void; onMic(): void }) {
  const { state, listening, processingAudio, line, level, engine } = snapshot
  const t = strings[state.lang]
  const draft = state.queue[0]
  const busy = state.phase === 'interpreting' || state.phase === 'saving'
  return <section className="space-y-4 px-5 py-5">
    {state.total > 1 && <p className="text-right font-semibold tabular-nums text-teal-950">{format(t.progress, { i: state.position, n: state.total })}</p>}
    <SpeechBubble lines={state.lines.length ? state.lines : busy ? [t.thinking] : []} line={line} />
    {draft && <>
      <DangerBanner signs={draft.danger_signs} lang={state.lang} />
      <FieldCards draft={draft} lang={state.lang} people={state.beneficiaries} />
    </>}
    {(state.interim || state.heard) && <p className="break-words text-sm text-slate-700">{t.heardLabel}: {state.interim || state.heard}</p>}
    {engine && <p className="text-sm text-slate-600">{format(t.understandingStatus, { engine })}</p>}
    <Chips state={state} dispatch={dispatch} />
    {state.phase === 'confirming' && <div className="grid grid-cols-2 gap-2">
      <button type="button" onClick={() => dispatch({ type: 'TAP_YES' })} className="rounded-xl bg-[#0F766E] px-3 text-lg font-bold text-white">
        <span aria-hidden="true">✓ </span>{t.yes}
      </button>
      <button type="button" onClick={() => dispatch({ type: 'TAP_NO' })} className="rounded-xl border border-teal-800/25 bg-white px-3 text-lg font-bold text-teal-950">
        <span aria-hidden="true">× </span>{t.no}
      </button>
    </div>}
    {processingAudio && <p role="status">{t.thinking}</p>}
    {listening && <Waveform level={level} />}
    <MicButton active={listening} disabled={busy} label={listening || processingAudio ? t.tapToStop : t.tapToSpeak} onClick={onMic} />
  </section>
}
