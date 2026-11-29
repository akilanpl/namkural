import { expect, it } from 'vitest'
import type { Health } from '../api/types'
import { chooseProviders } from '../voice/providerSelector'
import type { Preference } from '../voice/providerSelector'

const health: Health = { status: 'ok', app: 'namkural', version: '0.1.0', db: 'ok',
  keys: { sarvam: true, groq: true }, now: '2026-12-02T12:00:00+05:30',
  providers: { stt: 'sarvam', tts: 'sarvam', llm: 'groq' }, limits: { daily_cap: 400, used_today: 0 } }
const keyless: Health = { ...health, keys: { sarvam: false, groq: false },
  providers: { stt: 'browser', tts: 'browser', llm: 'rules' } }

it.each<[Health | null, Preference, number, string | undefined, string, string, string | null]>([
  [null, 'cloud', 0, undefined, 'browser', 'rules', null],
  [keyless, 'cloud', 0, undefined, 'browser', 'rules', null],
  [health, 'builtin', 0, undefined, 'browser', 'groq', null],
  [health, 'cloud', 0, undefined, 'sarvam', 'groq', null],
  [health, 'cloud', 1, 'timeout', 'sarvam', 'groq', 'cloudFallback'],
  [health, 'cloud', 2, 'timeout', 'browser', 'groq', 'cloudFallback'],
  [health, 'cloud', 2, 'rate_limited', 'browser', 'groq', 'cloudLimit'],
  [health, 'cloud', 2, 'cap_reached', 'browser', 'groq', 'cloudLimit'],
])('selects by keys, preference, failure count and last error', (health, preference, cloudFailures, lastFailure, voice, llmLabel, notice) => {
  expect(chooseProviders({ health, preference, cloudFailures, lastFailure })).toEqual({
    stt: voice, tts: voice, llmLabel, notice,
  })
})
