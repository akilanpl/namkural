let context: AudioContext | undefined

export function primeBeep() {
  try {
    context ??= new AudioContext()
    void context.resume().catch(() => {})
  } catch { /* Visual listening state remains available. */ }
}

export function beep() {
  if (!context || context.state !== 'running') return
  try {
    const tone = context.createOscillator()
    const gain = context.createGain()
    const end = context.currentTime + 0.12
    tone.frequency.value = 440
    gain.gain.setValueAtTime(0.08, context.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, end)
    tone.connect(gain).connect(context.destination)
    tone.onended = () => { tone.disconnect(); gain.disconnect() }
    tone.start()
    tone.stop(end)
  } catch { /* A suspended or unavailable audio device is optional. */ }
}
