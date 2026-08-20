/**
 * The mark is a building silhouette punched out of an ink block -- closer to a
 * stamped municipal seal than a startup logo, which is the register the whole
 * product is written in.
 */
export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-baseline gap-2 ${className}`}>
      <svg
        width="20" height="22" viewBox="0 0 20 22" aria-hidden
        className="translate-y-[2px]"
      >
        <rect x="0" y="0" width="20" height="22" rx="2" fill="var(--ink)" />
        <rect x="4" y="5"  width="3" height="3" fill="var(--paper)" />
        <rect x="9" y="5"  width="3" height="3" fill="var(--paper)" />
        <rect x="4" y="10" width="3" height="3" fill="var(--paper)" />
        <rect x="9" y="10" width="3" height="3" fill="var(--signal)" />
        <rect x="4" y="15" width="8" height="7" fill="var(--paper)" />
        <rect x="7" y="18" width="2" height="4" fill="var(--ink)" />
      </svg>
      <span className="font-display text-[1.35rem] leading-none tracking-tight">AptRight</span>
    </span>
  );
}
