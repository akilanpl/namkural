import type { Snapshot } from '../dialogue/controller'
import { RecordingControls } from './RecordingControls'
import { Waveform } from './Waveform'
import { SpeechBubble } from './SpeechBubble'

export function ListeningScreen({ snapshot, onMic, onFinish, onCancel }: { snapshot: Snapshot; onMic(): void; onFinish(): void; onCancel(): void }) {
  const { state, processingAudio, level, line } = snapshot
  return <section className="space-y-3 px-5 py-7 text-center">
    {!processingAudio && <Waveform level={level} />}
    <SpeechBubble lines={state.lines} line={line} />
    {state.interim && <p aria-live="polite" className="text-xl break-words">{state.interim}</p>}
    <RecordingControls snapshot={snapshot} onMic={onMic} onFinish={onFinish} onCancel={onCancel} />
  </section>
}
