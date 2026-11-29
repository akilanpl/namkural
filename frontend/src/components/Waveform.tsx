export function Waveform({ level }: { level: number | null }) {
  return <div aria-hidden="true" className={`flex h-20 items-center justify-center gap-1.5 ${level === null ? 'motion-safe:animate-pulse' : ''}`}>
    {[2, 4, 6, 8, 6, 4, 2].map((height, index) =>
      <span key={index} className="w-2 rounded-full bg-[#0F766E]" style={{ height: 6 + height * (1 + (level ?? 0.35) * 6) }} />)}
  </div>
}
