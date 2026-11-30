import type { CareDraft, Programme } from './care'

export type Lang = 'ta' | 'hi' | 'en'
export type Category = 'pregnant' | 'newborn' | 'child' | 'tb' | 'other'
export type Activity = 'anc_visit' | 'immunisation' | 'follow_up' | 'awareness' | 'referral' | 'counselling'
export type Place = 'PHC' | 'CHC' | 'SubCentre' | 'Anganwadi' | 'Hospital'
export type Service = 'iron_tablet' | 'folic_acid' | 'calcium' | 'tt_injection' | 'bcg' | 'opv' | 'pentavalent' | 'mr_vaccine' | 'vitamin_a' | 'ors' | 'bp_check' | 'weight_check' | 'tb_medicine'
export type Danger = 'bleeding' | 'convulsions' | 'severe_headache' | 'no_fetal_movement' | 'newborn_fever'
export type Field = 'beneficiary' | 'category' | 'gestation_or_age_months' | 'activity' | 'next_visit_date'
export type Asking = Field | 'confirm' | 'correction_field'
export type Candidate = { id: number; name: string; husband_name: string | null; village: string | null; category: Category }
export type Beneficiary = Candidate & { aliases: string[]; husband_aliases: string[]; gestation_or_age_months: number | null }

export interface Draft {
  beneficiary_id: number | null
  beneficiary_name: string | null
  beneficiary_mention?: string | null
  category: Category | null
  activity: Activity | null
  gestation_or_age_months: number | null
  next_visit_date: string | null
  next_visit_place: Place | null
  visit_date: string
  services_given: Service[]
  danger_signs: Danger[]
  field_conflicts?: Field[]
  field_provenance?: Record<string, 'rules' | 'groq' | 'user_corrected' | 'register'>
  field_evidence?: Record<string, { text: string; kind: 'explicit' | 'normalized' }>
  field_confidence: Record<string, number>
  missing: Field[]
  ambiguous: { beneficiary?: Candidate[] }
  source_text: string
}

export type Context = { draft: Draft; asking_field: Asking; final_visit?: VisitPayload }
export type Command = 'stop' | 'back' | 'repeat' | 'cancel'
export interface Interpretation {
  drafts: Draft[]
  engine: 'rules' | 'rules+groq'
  warnings: string[]
  today: string
  intent: 'record_visit' | 'answer' | 'confirm_yes' | 'confirm_no' | 'command' | 'care_action' | 'unknown'
  command: Command | null
  correction_field: Field | null
  answered: boolean
  confirmation_token?: string
  confirmation_error?: NonNullable<ValidationBody['error']>
  care_queue?: CareDraft[]
  care?: CareDraft
  llm?: { used: boolean; model: string | null; latency_ms: number | null; fallback_reason: string | null }
}

export interface Health {
  status: 'ok'
  sarvam_health?: Record<'stt' | 'tts', { configured: boolean; ready: boolean | null; last_success?: string | null; failure?: string | null; http_status?: number | null; retryable?: boolean }>
  app: 'namkural'
  version: string
  db: 'ok'
  keys: { sarvam: boolean; groq: boolean }
  now: string
  providers: { stt: 'sarvam' | 'browser'; llm: 'groq' | 'rules'; tts: 'sarvam' | 'browser' }
  limits: { daily_cap: number; used_today: number }
}

export type VisitPayload = Pick<Draft, 'visit_date' | 'next_visit_date' | 'next_visit_place' | 'gestation_or_age_months' | 'services_given' | 'danger_signs'> & {
  idempotency_key: string; beneficiary_id: number; category: Category; activity: Activity; transcript: string; language: Lang
}
export type SavePayload = VisitPayload & { confirmation_token: string }
type Followup = {
  id: number; visit_id: number; beneficiary_id: number; due_date: string; place: Place | null
  status: 'open' | 'done'; reminder_times: string[]
}
export type FollowupItem = Omit<Followup, 'visit_id' | 'status'> & {
  visit_id: number | null; status: 'open' | 'done' | 'cancelled'
  beneficiary_name: string; husband_name?: string | null; referral_id?: number | null; programme?: Programme
  activity: Activity; bucket: 'overdue' | 'due_today' | 'upcoming' | 'done' | 'cancelled'; danger_signs: Danger[]
}
export type SaveResult = {
  duplicate: boolean
  visit: Omit<VisitPayload, 'transcript' | 'language'> & { id: number; created_at: string; transcript: string | null; language: Lang | null }
  followup: (Followup & { done_at: string | null }) | null
}
export type ValidationBody = { error?: { code: string; missing?: string[]; invalid?: Record<string, string> } }
