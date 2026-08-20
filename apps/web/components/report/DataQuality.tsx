import type { DataQualityNotice } from '@aptscore/contracts';

/**
 * Data quality is a first-class part of the report, not a footnote. If we do
 * not know something, the user reads that in the same visual weight as the
 * things we do know.
 */
export function DataQuality({ notices }: { notices: DataQualityNotice[] }) {
  if (notices.length === 0) return null;
  return (
    <section aria-labelledby="dq-heading" className="rounded-sm border border-rule bg-paper-raised p-6 shadow-card">
      <h2 id="dq-heading" className="font-display text-xl">
        What we know, and what we don&rsquo;t
      </h2>
      <ul className="mt-4 space-y-3">
        {notices.map((n, i) => (
          <li key={`${n.code}-${i}`} className="flex gap-3 text-sm leading-relaxed">
            <span
              aria-hidden
              className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                n.severity === 'warning' ? 'bg-caution' : 'bg-rule'
              }`}
            />
            <span className="text-ink-soft">
              <span className="sr-only">{n.severity === 'warning' ? 'Warning: ' : 'Note: '}</span>
              {n.message}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
