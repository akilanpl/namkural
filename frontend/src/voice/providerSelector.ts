import type { Health } from '../api/types'

export type Preference = 'cloud' | 'builtin'
export type CloudNotice = 'cloudFallback' | 'cloudLimit'
export const isCloudLimit = (code?: string) => code === 'rate_limited' || code === 'cap_reached'

export function chooseProviders({ health, preference, cloudFailures, lastFailure }: {
  health: Health | null; preference: Preference; cloudFailures: number; lastFailure?: string
}) {
  const configured = Boolean(health?.keys.sarvam) && preference === 'cloud'
  const voice = configured && cloudFailures < 2 ? 'sarvam' : 'browser'
  return {
    stt: voice, tts: voice,
    llmLabel: health?.keys.groq ? 'groq' : 'rules',
    notice: configured && cloudFailures ? isCloudLimit(lastFailure) ? 'cloudLimit' : 'cloudFallback' : null,
  } as const
}
