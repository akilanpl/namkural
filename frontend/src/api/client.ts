import type { Beneficiary, Context, FollowupItem, Health, Interpretation, Lang, SavePayload, SaveResult, ValidationBody } from './types'

export class ApiError extends Error {
  constructor(readonly status: number, readonly body: ValidationBody) {
    super(String(status))
  }
}

async function request<T>(endpoint: string, payload?: object, signal?: AbortSignal): Promise<T> {
  const timeout = AbortSignal.timeout(endpoint === 'interpret' ? 30_000 : 10_000)
  const response = await fetch('/api/' + endpoint, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    ...(payload && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
  })
  if (!response.ok) throw new ApiError(response.status, await response.json().catch(() => ({})))
  return response.json()
}

export const api = {
  health: () => request<Health>('health'),
  beneficiaries: () => request<Beneficiary[]>('beneficiaries'),
  followups: () => request<FollowupItem[]>('followups?status=open'),
  timeline: () => request<FollowupItem[]>('followups'),
  interpret: (transcript: string, language: Lang, context?: Context, explicitIdentity?: boolean, signal?: AbortSignal, corrected?: boolean) =>
    request<Interpretation>('interpret', { transcript, language, context, explicit_identity: explicitIdentity, transcript_corrected: corrected, care_actions: explicitIdentity }, signal),
  save: (payload: SavePayload) => request<SaveResult>('visits', payload),
}
