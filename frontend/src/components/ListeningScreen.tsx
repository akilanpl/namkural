import type { Snapshot } from '../dialogue/controller'
import { RecordingControls } from './RecordingControls'
import { Waveform } from './Waveform'
import { strings } from '../i18n/strings'
import { SpeechBubble } from './SpeechBubble'

export function ListeningScreen({ snapshot, onMic, onFinish, onCancel }: { snapshot: Snapshot; onMic(): void; onFinish(): void; onCancel(): void }) {
  const { state, processingAudio, level, line } = snapshot
  return <section className="listening-panel">
    <div className="mic-disc listening-disc" aria-hidden="true"><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-3 0h6"/></svg></div>
    {!processingAudio && <Waveform level={level} />}
    <SpeechBubble lines={state.lines} line={line} />
    {state.interim && <p className="helper break-words">{strings[state.lang].interimLabel} · {state.interim}</p>}
    <RecordingControls snapshot={snapshot} onMic={onMic} onFinish={onFinish} onCancel={onCancel} />
  </section>
}
