import type { Place } from './types'

export type CareKind = 'followup_create' | 'followup_complete' | 'followup_reschedule' | 'followup_cancel'
  | 'referral_create' | 'referral_status' | 'kit_item' | 'received' | 'issued' | 'adjusted' | 'discarded'
export type Programme = 'maternal' | 'child' | 'immunisation' | 'tb' | 'ncd' | 'general' | 'referral' | 'kit'
export type ReferralStatus = 'pending' | 'attended' | 'not_attended' | 'cancelled' | 'unknown'
export type Source = 'worker_observed' | 'beneficiary_reported' | 'clinician_reported' | 'reported_unspecified'
export type CareAction = {
  kind: CareKind; idempotency_key: string; id?: number | null; beneficiary_id?: number | null
  due?: string | null; place?: Place | null; clinician?: string | null; source?: Source; status?: ReferralStatus
  name?: string | null; unit?: string | null; batch?: string | null; expires_on?: string | null
  threshold?: number | null; quantity?: number | null; note?: string | null; programme?: Programme | null
}
export type CareField = 'beneficiary' | 'task' | 'item' | 'date' | 'facility' | 'quantity' | 'note'
export type CareDraft = {
  action: CareAction; field: CareField | null; choices: { id: number; label: string }[]; subject?: string | null; previous_due?: string | null
}
export type Referral = {
  id: number; beneficiary_id: number; beneficiary_name: string; husband_name: string | null; destination: Place
  visit_id: number | null; referred_on: string; expected_on: string | null; scheduled_on: string | null; clinician: string | null
  source: Source; status: ReferralStatus; attendance_source: Source | null; note: string | null
}
export type KitItem = { id: number; name: string; unit: string; balance: number; low: boolean; batch: string; expires_on: string | null }
export type Movement = { id: number; kind: 'received' | 'issued' | 'adjusted' | 'discarded'; quantity: number; moved_on: string; note: string | null }

async function request<T>(path: string, payload?: object): Promise<T> {
  const response = await fetch('/api/care/' + path, {
    signal: AbortSignal.timeout(10_000),
    ...(payload && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
  })
  const data = await response.json()
  if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : data.error?.code ?? 'request_failed')
  return data
}

export function actionKey() {
  return globalThis.crypto?.randomUUID?.() ??
    Array.from({ length: 4 }, () => Math.floor(Math.random() * 2 ** 32).toString(16).padStart(8, '0')).join('')
}

export const careApi = {
  referrals: () => request<Referral[]>('referrals'),
  kit: () => request<KitItem[]>('kit'),
  movements: (id: number) => request<Movement[]>(`kit/${id}/movements`),
  resolve: (draft: CareDraft, answer: { text?: string; choice?: number }) =>
    request<CareDraft>('resolve', { action: draft.action, field: draft.field, candidates: draft.choices.map(choice => choice.id), ...answer }),
  async save(action: CareAction) {
    const { confirmation_token } = await request<{ confirmation_token: string | null }>('confirm', { action, approved: true })
    return request<{ id: number; duplicate: boolean }>('actions', { action, confirmation_token })
  },
}
