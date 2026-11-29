import type { Beneficiary, Context, FollowupItem, Health, Interpretation, Lang, SavePayload, SaveResult, ValidationBody } from './types'

export class ApiError extends Error {
  constructor(readonly status: number, readonly body: ValidationBody) {
    super(String(status))
  }
}

async function request<T>(endpoint: string, payload?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api/' + endpoint, {
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000),
    ...(payload && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
  })
  if (!response.ok) throw new ApiError(response.status, await response.json().catch(() => ({})))
  return response.json()
}

export const api = {
  health: () => request<Health>('health'),
  beneficiaries: () => request<Beneficiary[]>('beneficiaries'),
  followups: () => request<FollowupItem[]>('followups?status=open'),
  interpret: (transcript: string, language: Lang, context?: Context, explicitIdentity?: boolean, signal?: AbortSignal) =>
    request<Interpretation>('interpret', { transcript, language, context, explicit_identity: explicitIdentity }, signal),
  save: (payload: SavePayload) => request<SaveResult>('visits', payload),
}
