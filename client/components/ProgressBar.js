// Thin progress bar in the show colour (--show comes from the nearest parent).
export default function ProgressBar({ value, max, className = "" }) {
  const pct = max ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className={`h-[3px] w-full bg-tone ${className}`} aria-hidden="true">
      <div className="h-full bg-[var(--show)]" style={{ width: `${pct}%` }} />
    </div>
  );
}
