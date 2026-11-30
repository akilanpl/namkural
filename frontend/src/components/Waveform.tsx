export function Waveform({ level }: { level: number | null }) {
  if (level === null) return null
  return <div aria-hidden="true" className="voice-waveform">
    {[2, 4, 7, 4, 9, 6, 3, 8, 5, 3].map((height, index) =>
      <span key={index} className="voice-bar" style={{ height: 6 + height * (1 + Math.max(0, Math.min(1, level)) * 5) }} />)}
  </div>
}
