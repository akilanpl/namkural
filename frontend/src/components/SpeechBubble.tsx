export function SpeechBubble({ lines, line, label }: { lines: string[]; line: number | null; label?: string }) {
  if (!lines.length) return null
  return <div aria-live="polite" className="speech-bubble">
    {label && <p className="speech-label">{label}</p>}
    {lines.map((text, index) => <p key={index} className={`rounded-lg px-2 ${line === index ? 'speech-highlight' : ''}`}>{text}</p>)}
  </div>
}
