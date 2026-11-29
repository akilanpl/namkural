export function Waveform({ level }: { level: number | null }) {
  if (level === null) return null
  return <div aria-hidden="true" className="flex h-16 items-center justify-center gap-1.5">
    {[2, 4, 6, 8, 6, 4, 2].map((height, index) =>
      <span key={index} className="w-2 rounded-full bg-[#0F766E]" style={{ height: 6 + height * (1 + Math.max(0, Math.min(1, level)) * 5) }} />)}
  </div>
}
