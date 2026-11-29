import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { BottomNav } from '../components/BottomNav'
import { Header } from '../components/Header'
import { HomeScreen } from '../components/HomeScreen'
import { RecordingControls } from '../components/RecordingControls'
import { TranscriptReview } from '../components/TranscriptReview'
import { Waveform } from '../components/Waveform'
import { createVoiceCoreController } from '../dialogue/controller'
import { initialState } from '../dialogue/reducer'
import { strings } from "../i18n/strings"

const state = initialState('en')
const snapshot = { ...createVoiceCoreController().getSnapshot(), state }
const noop = vi.fn()
const controls = { onMic: noop, onFinish: noop, onCancel: noop }

it('shows the microphone and an empty work overview with genuine empty data', () => {
  const html = renderToStaticMarkup(<HomeScreen snapshot={{ ...snapshot, followups: [] }} onMic={noop} />)
  expect(html).toContain('Start listening')
  expect(html).toContain('No follow-ups to show.')
})

it('labels the current navigation destination and language', () => {
  expect(renderToStaticMarkup(<BottomNav lang="en" tab="home" onTab={noop} />)).toContain('aria-current="page"')
  const header = renderToStaticMarkup(<Header snapshot={snapshot} onLang={noop} onPreference={noop} onSilence={noop} />)
  expect(header).toContain('aria-pressed="true"')
  expect(header).toContain('English')
})

it('distinguishes microphone opening from recording and processing', () => {
  const opening = { ...snapshot, listening: true, preference: 'cloud' as const }
  const pending = renderToStaticMarkup(<RecordingControls {...controls} snapshot={opening} />)
  expect(pending).toContain('Opening microphone')
  expect(pending).toContain('Finish &amp; process')
  expect(pending).toContain('Cancel recording')
  const active = renderToStaticMarkup(<RecordingControls {...controls} snapshot={{ ...opening, preference: 'builtin' }} />)
  expect(active).toContain('Listening…')
  const processing = renderToStaticMarkup(<RecordingControls {...controls} snapshot={{ ...opening, listening: false, processingAudio: true }} />)
  expect(processing).toContain('Transcribing')
  expect(processing).not.toContain('Finish &amp; process')
})

it('renders waveform bars only for a measured input', () => {
  expect(renderToStaticMarkup(<Waveform level={null} />)).toBe('')
  expect(renderToStaticMarkup(<Waveform level={0.5} />)).toContain('aria-hidden="true"')
})

it('shows the actual transcript with a labelled correction field', () => {
  const html = renderToStaticMarkup(<TranscriptReview dispatch={noop} snapshot={{
    ...snapshot, state: { ...state, manualTurns: true, heard: 'Lakshmi visited the PHC.' },
  }} />)
  expect(html).toContain('What you said')
  expect(html).toContain('Lakshmi visited the PHC.')
  expect(html).toContain('aria-label="Corrected visit text"')
})

it('uses Tamil feedback when a saved visit has no follow-up', () => {
  expect(strings.ta.noFollowup).toBe('தொடர் வருகை எதுவும் திட்டமிடப்படவில்லை')
})

it('localizes the Tamil demo input and follow-up activity', () => {
  expect(strings.ta.simulate).toBe('மாதிரி உரையை உள்ளிடுங்கள்')
  expect(strings.ta.follow_up).toBe('தொடர் வருகை')
})
