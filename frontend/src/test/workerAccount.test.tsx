import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { DemoLogin, WorkerProfile } from '../components/WorkerAccount'
import { acceptsDemoCredentials, demoSessionActive, demoWorker, setDemoSession } from '../config/demoWorker'

it('accepts the public demo credentials and rejects incorrect input', () => {
  expect(acceptsDemoCredentials(demoWorker.id, demoWorker.pin)).toBe(true)
  expect(acceptsDemoCredentials(demoWorker.id, '0000')).toBe(false)
  expect(acceptsDemoCredentials('other-worker', demoWorker.pin)).toBe(false)
})

it('opens Home first and stores only the demo session marker', () => {
  const entries = new Map<string, string>()
  const storage = { getItem: (key: string) => entries.get(key) ?? null, setItem: entries.set.bind(entries) }
  expect(demoSessionActive(storage)).toBe(true)
  setDemoSession(storage, false)
  expect(demoSessionActive(storage)).toBe(false)
  setDemoSession(storage, true)
  expect(demoSessionActive(storage)).toBe(true)
  expect([...entries.values()]).toEqual(['active'])
})

it('prefills the fictional login and renders each supported locale', () => {
  for (const lang of ['ta', 'en', 'hi'] as const) {
    const html = renderToStaticMarkup(<DemoLogin lang={lang} onLang={vi.fn()} onSignIn={vi.fn()} />)
    expect(html).toContain(demoWorker.id)
    expect(html).toContain('type="password"')
    expect(html).toContain(`value="${lang}" lang="${lang}" selected=""`)
  }
})

it('masks each private value and announces aggregate loading', () => {
  const html = renderToStaticMarkup(<WorkerProfile lang="en" onLang={vi.fn()} onHome={vi.fn()}
    onSignOut={vi.fn()} onWork={vi.fn()} onKit={vi.fn()} />)
  for (const label of ['Show Age', 'Show Residential address', 'Show Personal phone']) {
    expect(html).toContain(`aria-label="${label}"`)
  }
  expect(html).not.toContain(demoWorker.address)
  expect(html).not.toContain(demoWorker.phone)
  expect(html).not.toContain(`>${demoWorker.age}<`)
  expect(html).toContain('role="status"')
  expect(html).toContain('Totals are shared across the workspace.')
})
