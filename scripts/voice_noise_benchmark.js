// Run as an async function in DevTools on a Sarvam-enabled NamKural test instance.
// One synthesized utterance, three STT calls. Audio stays in browser memory.
// The result reports aggregate scores only and never saves a visit.
async function voiceNoiseBenchmark() {
  const reference = 'இன்னிக்கு லட்சுமி வீட்டுக்குப் போனேன். அவங்க ஏழு மாசம் கர்ப்பம். Follow-up முடிச்சேன். அடுத்த வருகை PHC.'
  const normalize = text => text.normalize('NFC').toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim().split(/\s+/).filter(Boolean)
  const expected = normalize(reference)
  function errors(actual) {
    let row = Array.from({ length: actual.length + 1 }, (_, i) => i)
    for (const [index, token] of expected.entries()) {
      const next = [index + 1]
      for (let j = 1; j <= actual.length; j++) {
        next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + Number(token !== actual[j - 1]))
      }
      row = next
    }
    return row[actual.length]
  }

  const response = await fetch('/api/tts', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ language: 'ta', text: reference }),
  })
  if (!response.ok) return { stage: 'tts', status: response.status }
  const context = new AudioContext()
  try {
    await context.resume()
    const original = await context.decodeAudioData(await response.arrayBuffer())
    const type = 'audio/webm;codecs=opus'
    if (!MediaRecorder.isTypeSupported(type)) return { stage: 'recorder', supported: false }
    const conditions = [
      { label: 'quiet conversational', gain: 0.8, noiseRatio: 0 },
      { label: 'quiet speech with simulated household noise', gain: 0.2, noiseRatio: 0.18 },
      { label: 'conversational speech with simulated road/crowd noise', gain: 0.8, noiseRatio: 0.45 },
    ]
    const speech = original.getChannelData(0)
    async function score({ label, gain, noiseRatio }) {
      const buffer = context.createBuffer(1, speech.length, original.sampleRate)
      const signal = buffer.getChannelData(0)
      const power = Math.sqrt(speech.reduce((sum, value) => sum + value * value, 0) / speech.length)
      let seed = 31
      let low = 0
      for (let i = 0; i < speech.length; i++) {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
        const white = seed / 2147483648 - 1
        low = 0.96 * low + 0.04 * white
        const noise = (0.35 * white + 3 * low) * (0.8 + 0.2 * Math.sin(i / original.sampleRate * 8))
        signal[i] = Math.min(1, Math.max(-1, gain * (speech[i] + noise * power * noiseRatio * 3)))
      }
      const source = context.createBufferSource()
      const stream = context.createMediaStreamDestination()
      source.buffer = buffer
      source.connect(stream)
      const recorder = new MediaRecorder(stream.stream, { mimeType: type })
      const pieces = []
      recorder.ondataavailable = e => { if (e.data.size) pieces.push(e.data) }
      try {
        await new Promise((resolve, reject) => {
          recorder.onerror = reject
          recorder.onstop = resolve
          source.onended = () => recorder.stop()
          recorder.start()
          source.start(context.currentTime + 0.15)
        })
        const form = new FormData()
        form.append('language', 'ta')
        form.append('file', new Blob(pieces, { type }), 'synthetic.webm')
        const stt = await fetch('/api/stt?complete=true', { method: 'POST', body: form })
        const result = await stt.json()
        if (!stt.ok) return { label, stage: 'stt', status: stt.status, code: result.error?.code }
        const interpretation = await fetch('/api/interpret', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ language: 'ta', explicit_identity: true, transcript: result.transcript }),
        })
        if (!interpretation.ok) return { label, stage: 'interpret', status: interpretation.status }
        const draft = (await interpretation.json()).drafts?.[0]
        const clauses = {
          lakshmi: draft?.ambiguous?.beneficiary?.length === 2,
          sevenMonthsPregnant: draft?.category === 'pregnant' && draft?.gestation_or_age_months === 7,
          followUpCompleted: draft?.activity === 'follow_up',
          phc: draft?.next_visit_place === 'PHC',
        }
        return { label, status: stt.status, transport: result.transport, referenceMs: Math.round(original.duration * 1000),
          receivedMs: result.duration_ms, chunks: pieces.length, wordEdits: errors(normalize(result.transcript)),
          referenceWords: expected.length, clauses }
      } finally {
        stream.stream.getTracks().forEach(track => track.stop())
      }
    }
    return await Promise.all(conditions.map(score))
  } finally {
    await context.close()
  }
}
