import type { Asking, Beneficiary, Context, Draft, Field, Interpretation, Lang, SavePayload, SaveResult, ValidationBody } from '../api/types'
import type { SttError } from '../voice/types'

export type Mode = 'new_visit' | 'answer'
export type Notice = 'careIntentUnclear' | 'cloudAuthentication' | 'cloudInput' | 'cloudRateLimited' | 'voiceUnavailable' | 'transcriptionFailed' | 'micDenied' | 'noMic' | 'speechBlocked' | 'speechNetwork' | 'speechInterrupted' | 'speechSilent' | 'unsupported' | 'network' | 'noVoice' | 'saveFailed' | 'cloudFallback' | 'cloudLimit'
export type Phase = 'idle' | 'listening' | 'interpreting' | 'clarifying' | 'confirming' | 'correcting' | 'saving' | 'saved' | 'error'
export interface State {
  lang: Lang
  manualTurns?: boolean
  phase: Phase
  listenMode: Mode | null
  queue: Draft[]
  position: number
  total: number
  asking: Asking | null
  failures: number
  chips: boolean
  lines: string[]
  interim: string
  heard: string
  originalTranscript?: string
  correctedTranscript?: string
  idempotencyKey: string | null
  confirmationToken: string | null
  results: SaveResult[]
  beneficiaries: Beneficiary[]
  serverToday: string
  notice: Notice | null
  paused: boolean
  afterSpeak: 'listen' | 'none'
  demoOpen: boolean
}
export type Event =
  | { type: 'MIC_TAP' | 'STOP_LISTENING' | 'CANCEL_AUDIO' | 'SILENCE' | 'INTERPRET_FAILED' | 'TTS_DONE' | 'TAP_YES' | 'TAP_NO' | 'TOGGLE_DEMO' | 'CONFIRMATION_EXPIRED' | 'DISCARD_VISIT' }
  | { type: 'INTERIM'; text: string }
  | { type: 'TRANSCRIPT_FINAL'; text: string; confidence: number | null }
  | { type: 'STT_ERROR'; code: SttError }
  | { type: 'INTERPRETED'; response: Interpretation }
  | { type: 'TAP_CHOICE'; field: Field | 'correction_field'; value: string | number }
  | { type: 'SAVED'; response: SaveResult }
  | { type: 'SAVE_FAILED'; status: number; body: ValidationBody }
  | { type: 'SET_LANG'; lang: Lang }
  | { type: 'EDIT_VISIT'; changes: Partial<Pick<Draft, 'beneficiary_id' | 'category' | 'activity' | 'gestation_or_age_months' | 'visit_date' | 'next_visit_date' | 'next_visit_place' | 'services_given' | 'danger_signs'>> }
  | { type: 'CORRECT_TRANSCRIPT'; text: string }
  | { type: 'DEMO_UTTERANCE'; text: string; lang: Lang }
  | { type: 'BENEFICIARIES_LOADED'; beneficiaries: Beneficiary[] }
  | { type: 'SERVER_TODAY'; today: string }
  | { type: 'NOTICE'; notice: Notice }
  | { type: 'KEY'; uuid: string }

export type Effect =
  | { type: 'speak'; lines: string[]; afterSpeak: 'listen' | 'none' }
  | { type: 'listen'; mode: Mode }
  | { type: 'stopAudio' | 'stopListening' | 'key' }
  | { type: 'interpret'; transcript: string; language: Lang; context?: Context }
  | { type: 'save'; payload: SavePayload }
export type Transition = { state: State; effects: Effect[] }
