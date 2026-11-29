import { expect, it } from 'vitest'
import { canChangeVoiceEngine, createVoiceCoreController } from '../dialogue/controller'

it('allows engine changes while the worker is reviewing or answering a draft', () => {
  const snapshot = createVoiceCoreController().getSnapshot()
  for (const phase of ['clarifying', 'correcting', 'confirming'] as const) {
    expect(canChangeVoiceEngine({ ...snapshot, state: { ...snapshot.state, phase } })).toBe(true)
  }
})

it('prevents engine changes while voice activity or a save is in progress', () => {
  const snapshot = createVoiceCoreController().getSnapshot()
  for (const busy of ['listening', 'processingAudio', 'speaking', 'extracting'] as const) {
    expect(canChangeVoiceEngine({ ...snapshot, [busy]: true })).toBe(false)
  }
  expect(canChangeVoiceEngine({ ...snapshot, state: { ...snapshot.state, phase: 'saving' } })).toBe(false)
})
