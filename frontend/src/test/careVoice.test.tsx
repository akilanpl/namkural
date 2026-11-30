import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { careApi } from '../api/care'
import type { CareDraft } from '../api/care'
import { api } from '../api/client'
import { CarePanel } from '../components/CarePanel'
import { createController } from '../dialogue/controller'
import type { SttHandlers, SttProvider, TtsProvider } from '../voice/types'

const transcript = 'PHC-la irundhu twenty ORS packets vandhuchu.'
const receipt: CareDraft = {
  action: { kind: 'received', idempotency_key: 'synthetic', id: 1, quantity: 20 },
  field: null, choices: [], subject: 'ORS · packets',
}

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

it('hands a final transcript to the care draft and saves only after explicit approval', async () => {
  vi.useFakeTimers()
  let capture!: SttHandlers
  const stt: SttProvider = { id: 'test', isSupported: () => true, start: (_options, handlers) => { capture = handlers },
    stop: vi.fn(), abort: vi.fn() }
  const speak = vi.fn<TtsProvider['speak']>((_lines, _lang, handlers) => handlers.onDone())
  const tts: TtsProvider = { id: 'test', isSupported: () => true, hasVoice: () => true, speak, stop: vi.fn() }
  const interpret = vi.spyOn(api, 'interpret').mockResolvedValue({
    intent: 'care_action', care: receipt, command: null, correction_field: null, answered: false, drafts: [], warnings: [], engine: 'rules', today: '2026-11-29',
  })
  const save = vi.spyOn(careApi, 'save').mockResolvedValue({ id: 1, duplicate: false })
  vi.spyOn(api, 'followups').mockResolvedValue([])
  const controller = createController(stt, tts, true)
  controller.setPreference('builtin')
  controller.mic()
  await vi.advanceTimersByTimeAsync(140)
  capture.onInterim('twenty')
  expect(interpret).not.toHaveBeenCalled()
  expect(speak).not.toHaveBeenCalled()
  capture.onFinal({ text: transcript, confidence: 1 })
  await vi.advanceTimersByTimeAsync(0)
  expect(interpret).toHaveBeenCalledOnce()
  expect(controller.getSnapshot().care).toEqual(receipt)
  expect(save).not.toHaveBeenCalled()
  await controller.careAnswer({ text: 'ஆமாம்' })
  expect(save).toHaveBeenCalledExactlyOnceWith(receipt.action)
  expect(controller.getSnapshot()).toMatchObject({ care: null, careResult: 'saved' })
  controller.stopAudio()
})

it('offers the filtered clarification choices without displaying a save button', () => {
  const markup = renderToStaticMarkup(<CarePanel draft={{ ...receipt, field: 'beneficiary',
    choices: [{ id: 1, label: 'Lakshmi · Murugan' }, { id: 2, label: 'Lakshmi · Selvam' }] }}
    lang="en" busy={false} onAnswer={vi.fn()} onClose={vi.fn()} />)
  expect(markup).toContain('Lakshmi · Murugan')
  expect(markup).toContain('Lakshmi · Selvam')
  expect(markup).not.toContain('Confirm update')
})

it('labels a reminder as creation and offers the timeline for an unmatched completion', () => {
  const handlers = { onAnswer: vi.fn(), onClose: vi.fn(), onWork: vi.fn() }
  const reminder = renderToStaticMarkup(<CarePanel draft={{
    action: { kind: 'followup_create', idempotency_key: 'create' }, field: 'beneficiary', choices: [],
  }} lang="en" busy={false} {...handlers} />)
  expect(reminder).toContain('Create follow-up')
  expect(reminder).not.toContain('Mark completed')
  const completion = renderToStaticMarkup(<CarePanel draft={{
    action: { kind: 'followup_complete', idempotency_key: 'complete' }, field: 'task', choices: [],
  }} lang="en" busy={false} {...handlers} />)
  expect(completion).toContain('Mark completed')
  expect(completion).toContain('No matching pending record')
  expect(completion).toContain("Today&#x27;s work")
})
