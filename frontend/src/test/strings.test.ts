import { expect, it } from 'vitest'
import { strings } from '../i18n/strings'

it('has the same nonempty keys in Tamil, Hindi and English', () => {
  const keys = Object.keys(strings.en).sort()
  for (const locale of Object.values(strings)) {
    expect(Object.keys(locale).sort()).toEqual(keys)
    expect(Object.values(locale).every(value => value.trim().length > 0)).toBe(true)
  }
})

it('keeps the cloud notices neutral and identical across locales', () => {
  for (const t of Object.values(strings)) {
    expect(t.cloudFallback).toBe('Cloud voice unavailable; using built-in voice.')
    expect(t.cloudLimit).toBe('Cloud limit reached; using built-in voice.')
    expect(t.cloudActive).toBe('Cloud voice active (Sarvam) · AI extraction (Groq)')
  }
})
