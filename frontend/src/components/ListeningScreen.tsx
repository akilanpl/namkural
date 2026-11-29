import type { Snapshot } from '../dialogue/controller'
import { strings } from '../i18n/strings'
import { MicButton } from './MicButton'
import { Waveform } from './Waveform'
import { SpeechBubble } from './SpeechBubble'

export function ListeningScreen({ snapshot, onMic }: { snapshot: Snapshot; onMic(): void }) {
  const { state, listening, processingAudio, level, line } = snapshot
  const t = strings[state.lang]
  return <section className="space-y-3 px-5 py-7 text-center">
    <p className="text-xl font-semibold" role="status">{processingAudio ? t.thinking : t.listening}</p>
    {!processingAudio && <Waveform level={level} />}
    <SpeechBubble lines={state.lines} line={line} />
    {state.interim && <p aria-live="polite" className="text-xl break-words">{state.interim}</p>}
    <MicButton large active={listening} label={listening || processingAudio ? t.tapToStop : t.tapToSpeak} onClick={onMic} />
  </section>
}
