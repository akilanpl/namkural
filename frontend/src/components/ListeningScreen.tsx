import type { Snapshot } from '../dialogue/controller'
import { RecordingControls } from './RecordingControls'
import { Waveform } from './Waveform'
import { strings } from '../i18n/strings'
import { InterfaceIcon } from './InterfaceIcon'
import { SpeechBubble } from './SpeechBubble'

export function ListeningScreen({ snapshot, onMic, onFinish, onCancel }: { snapshot: Snapshot; onMic(): void; onFinish(): void; onCancel(): void }) {
  const { state, processingAudio, level, line } = snapshot
  const t = strings[state.lang]
  return <section className="listening-panel">
    <header><h2>{processingAudio ? t.transcribing : snapshot.recording || snapshot.preference === "builtin" ? t.recording : t.openingMic}</h2><p>{t.listeningLanguages}</p></header>
    {!processingAudio && <Waveform level={level} />}
    <div className="mic-disc listening-disc" aria-hidden="true"><InterfaceIcon name="mic" /></div>
    <SpeechBubble lines={state.lines} line={line} label={t.heardLabel} />
    {state.interim && <div className="speech-bubble"><p className="speech-label">{t.interimLabel}</p><p>{state.interim}</p></div>}
    <RecordingControls headingVisible snapshot={snapshot} onMic={onMic} onFinish={onFinish} onCancel={onCancel} />
  </section>
}
