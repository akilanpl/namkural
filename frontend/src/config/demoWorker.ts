import type { Lang } from '../api/types'

// All values are fictional. This PIN is a public demo fixture.
export const demoWorker = {
  name: { en: 'Meena Kanmani', ta: 'மீனா கண்மணி', hi: 'मीना कण्मणि' },
  initials: { en: 'MK', ta: 'மீ', hi: 'मी' },
  id: 'ASHA-TN-DEMO-014',
  pin: '0140',
  language: 'ta' as Lang,
  district: 'Demo District',
  block: 'Marudham Demo Block',
  locality: 'Thendral Demo Village',
  otherLocalities: 'Vaanam Demo Hamlet, Mullai Demo Colony',
  subCentre: 'Thendral Demo Sub-Centre',
  phc: 'Marudham Demo PHC',
  joined: 2019,
  age: 36,
  address: '00 Example Street, Demo Village',
  phone: '+91 00000 00000',
  facilitator: 'Kavitha Demo',
  anm: 'Revathi Demo',
} as const

const sessionKey = 'namkural.demo.session'

export function demoSessionActive(storage: Pick<Storage, 'getItem'>) {
  try { return storage.getItem(sessionKey) !== 'signed-out' } catch { return true }
}

export function setDemoSession(storage: Pick<Storage, 'setItem'>, active: boolean) {
  try { storage.setItem(sessionKey, active ? 'active' : 'signed-out') } catch { /* In-memory state still works. */ }
}

export function acceptsDemoCredentials(id: string, pin: string) {
  return id.trim().toUpperCase() === demoWorker.id && pin === demoWorker.pin
}
