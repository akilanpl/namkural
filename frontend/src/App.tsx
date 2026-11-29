import { useEffect, useState } from 'react'

interface Health {
  status: string
  keys: { sarvam: boolean; groq: boolean }
}

async function get<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal })
  if (!response.ok) throw new Error('Request failed')
  return response.json()
}

export default function App() {
  const [health, setHealth] = useState<Health>()
  const [count, setCount] = useState<number>()
  const [healthFailed, setHealthFailed] = useState(false)
  const [beneficiariesFailed, setBeneficiariesFailed] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    get<Health>('/api/health', signal).then(setHealth).catch(() => {
      if (!signal.aborted) setHealthFailed(true)
    })
    get<unknown[]>('/api/beneficiaries', signal).then(rows => setCount(rows.length)).catch(() => {
      if (!signal.aborted) setBeneficiariesFailed(true)
    })
    return () => controller.abort()
  }, [])

  const cloudStatus = health
    ? health.keys.sarvam && health.keys.groq
      ? 'configured'
      : 'not configured (built-in mode)'
    : healthFailed ? 'status unavailable' : 'checking'

  return (
    <main>
      <h1>NamKural – <span lang="ta">நம் குரல்</span></h1>
      <div aria-live="polite">
        <p>Backend: {health?.status ?? (healthFailed ? 'unavailable' : 'checking')}</p>
        <p>Beneficiaries: {count ?? (beneficiariesFailed ? 'unavailable' : 'loading')}</p>
        <p>Cloud voice: {cloudStatus}</p>
      </div>
    </main>
  )
}
