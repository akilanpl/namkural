import type { Beneficiary, Context, FollowupItem, Health, Interpretation, Lang, SavePayload, SaveResult, ValidationBody } from './types'

export class ApiError extends Error {
  constructor(readonly status: number, readonly body: ValidationBody) {
    super(String(status))
  }
}

async function request<T>(endpoint: string, payload?: object): Promise<T> {
  const response = await fetch('/api/' + endpoint, {
    signal: AbortSignal.timeout(10_000),
    ...(payload && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
  })
  if (!response.ok) throw new ApiError(response.status, await response.json().catch(() => ({})))
  return response.json()
}

export const api = {
  health: () => request<Health>('health'),
  beneficiaries: () => request<Beneficiary[]>('beneficiaries'),
  followups: () => request<FollowupItem[]>('followups?status=open'),
  interpret: (transcript: string, language: Lang, context?: Context) =>
    request<Interpretation>('interpret', { transcript, language, context }),
  save: (payload: SavePayload) => request<SaveResult>('visits', payload),
}
