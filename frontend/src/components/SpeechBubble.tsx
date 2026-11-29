export function SpeechBubble({ lines, line }: { lines: string[]; line: number | null }) {
  if (!lines.length) return null
  return <div aria-live="polite" className="space-y-1 rounded-2xl border border-teal-900/10 bg-white p-4 text-xl leading-relaxed">
    {lines.map((text, index) => <p key={index} className={`rounded-lg px-2 ${line === index ? 'bg-teal-100 font-semibold text-teal-950' : ''}`}>{text}</p>)}
  </div>
}
