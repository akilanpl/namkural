import type { Snapshot } from '../dialogue/controller'
import { strings } from '../i18n/strings'
import { RECORDING_WARNING_MS } from '../voice/recordingLimits'
import { MicButton } from './MicButton'

export function RecordingControls({ snapshot, onMic, onFinish, onCancel, headingVisible = false }: {
  snapshot: Snapshot; headingVisible?: boolean; onMic(): void; onFinish(): void; onCancel(): void
}) {
  const { state, listening, recording, processingAudio, speaking, extracting } = snapshot
  const t = strings[state.lang]
  if (!listening && !processingAudio) {
    return <MicButton label={t.startRecording} disabled={speaking || extracting || state.phase === 'interpreting' || state.phase === 'saving'} onClick={onMic} />
  }
  const seconds = Math.floor((recording?.elapsedMs ?? 0) / 1000)
  const browser = snapshot.preference === 'builtin'
  return <div className="space-y-3 text-center">
    <p className={headingVisible ? "sr-only" : "recording-status"} role="status">{processingAudio ? t.transcribing : recording || browser ? t.recording : t.openingMic}</p>
    {listening && !processingAudio && <p className="helper">{t.finishHint}</p>}
    {recording && <>
      <p>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')} · {t.recordingLimit}</p>
      <p>{recording.speech ? t.speechDetected : t.waitingForSpeech}</p>
      {recording.signal && <p>{recording.signal === 'weak' ? t.weakSignal : t.clippedSignal}</p>}
      {recording.elapsedMs >= RECORDING_WARNING_MS && <p className="recording-status" role="status">{t.recordingWarning}</p>}
    </>}
    <div className="flex flex-wrap justify-center gap-3">
      {listening && <button type="button" className="action-primary" onClick={onFinish}>{t.finishRecording}</button>}
      <button type="button" className="action-secondary" onClick={onCancel}>{t.cancelRecording}</button>
    </div>
  </div>
}
