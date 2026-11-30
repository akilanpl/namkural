export function MicButton({ label, active = false, large = false, disabled = false, onClick }: {
  label: string; active?: boolean; large?: boolean; disabled?: boolean; onClick(): void
}) {
  return <button type="button" onClick={onClick} disabled={disabled}
    className={`mic-button ${large ? "mic-button--hero" : ""} mx-auto flex min-w-36 flex-col items-center justify-center gap-3 rounded-2xl px-4 py-2 font-semibold text-teal-950 disabled:opacity-50`}>
    <span className={`mic-disc grid place-items-center rounded-full text-white ${large ? 'size-[120px]' : 'size-14'} ${active ? 'motion-safe:animate-pulse' : ''}`}>
      <svg aria-hidden="true" width={large ? 45 : 26} height={large ? 45 : 26} viewBox="0 0 24 24"
        fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {active ? <rect x="7" y="7" width="10" height="10" rx="1.5" /> :
          <><rect x="9" y="2" width="6" height="13" rx="3" /><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-3 0h6" /></>}
      </svg>
    </span>
    <span>{label}</span>
  </button>
}
