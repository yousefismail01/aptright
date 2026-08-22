/**
 * The mark: a building punched out of an ink block, one window lit in
 * vermilion. Closer to a stamped municipal seal than a startup logo, which is
 * the register the whole product is written in.
 *
 * Geometry is kept identical to app/icon.svg so the browser tab and the header
 * are recognisably the same thing rather than two near-misses.
 */
export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-baseline gap-2 ${className}`}>
      <svg width="27" height="27" viewBox="0 0 32 32" aria-hidden className="translate-y-[4px]">
        <rect width="32" height="32" rx="5" fill="var(--ink)" />
        <g fill="var(--paper)">
          <rect x="7" y="7" width="4.75" height="4.75" />
          <rect x="14.5" y="7" width="4.75" height="4.75" />
          <rect x="7" y="14.5" width="4.75" height="4.75" />
        </g>
        <rect x="14.5" y="14.5" width="4.75" height="4.75" fill="var(--signal)" />
        <path d="M7 22h12.25v6.5H7z" fill="var(--paper)" />
        <rect x="12" y="25.25" width="2.5" height="3.25" fill="var(--ink)" />
      </svg>
      <span className="font-display text-[1.65rem] leading-none tracking-tight">AptRight</span>
    </span>
  );
}
