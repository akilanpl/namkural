import { useState } from 'react'
import { VisitForm } from './VisitForm'
import { BeneficiaryDetails } from './BeneficiaryPicker'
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
  const person = state.beneficiaries.find(p => p.id === draft?.beneficiary_id)
  const busy = extracting || state.phase === 'interpreting' || state.phase === 'saving'
  const controlsBusy = listening || processingAudio || speaking || busy
  const [dirty, setDirty] = useState(false)
  const confirming = state.phase === "confirming"
  const identityChoices = !controlsBusy && state.asking === "beneficiary"
  return <section className="conversation-screen space-y-4">
    {state.total > 1 && <p className="text-right font-semibold tabular-nums text-teal-950">{format(t.progress, { i: state.position, n: state.total })}</p>}
    {extracting && <p role="status">{t.extracting}</p>}
    {confirming && <header className="review-intro"><h2>{t.reviewVisit}</h2><p>{t.reviewHint}</p>{state.correctedTranscript && <p className="helper">{t.correctedLabel}</p>}</header>}
    {!confirming && <SpeechBubble lines={state.lines.length ? state.lines : busy && !extracting ? [t.thinking] : []} line={line} />}
    {identityChoices && !state.manualTurns && <Chips state={state} dispatch={dispatch} />}
    {!confirming && <TranscriptReview snapshot={snapshot} dispatch={dispatch} />}
    {person && <BeneficiaryDetails person={person} lang={state.lang} />}
    {draft && <>
      <h2 className="section-title">{t.understandingTitle}</h2>
      <DangerBanner signs={draft.danger_signs} lang={state.lang} />
      {state.manualTurns ? <VisitForm key={JSON.stringify(draft)} draft={draft} lang={state.lang} people={state.beneficiaries}
        busy={controlsBusy} dirty={dirty} dispatch={dispatch} onDirty={setDirty} /> :
        <FieldCards draft={draft} lang={state.lang} people={state.beneficiaries} compact={confirming} />}
    </>}
    {confirming && <SpeechBubble lines={state.lines} line={line} label={t.readBack} />}
    {state.interim && <p className="helper break-words">{t.interimLabel} · {state.interim}</p>}
    {snapshot.groqFallback && <p role="status" className="text-sm text-slate-600">{t.groqFallbackRules}</p>}
    {!controlsBusy && !dirty && !identityChoices && <Chips state={state} dispatch={dispatch} />}
    {!controlsBusy && !dirty && confirming && <div className="review-actions">
      <button type="button" onClick={() => dispatch({ type: 'TAP_YES' })} className="action-primary">
        <span aria-hidden="true">✓ </span>{t.saveVisit}
      </button>
      <button type="button" onClick={() => dispatch({ type: 'TAP_NO' })} className="action-secondary">
        <span aria-hidden="true">× </span>{t.correctVisit}
      </button>
    </div>}
    {listening && <Waveform level={level} />}
    {!dirty && <RecordingControls snapshot={snapshot} onMic={onMic} onFinish={onFinish} onCancel={onCancel} />}
  </section>
}
