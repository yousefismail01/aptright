import type { DataQualityNotice } from '@aptscore/contracts';

/**
 * Data quality is a first-class part of the report, not a footnote. If we do
 * not know something, the user reads that in the same visual weight as the
 * things we do know.
 */
export function DataQuality({ notices }: { notices: DataQualityNotice[] }) {
  if (notices.length === 0) return null;
  return (
    <section aria-labelledby="dq-heading" className="rounded-xl border border-neutral-200 bg-white p-5">
      <h2 id="dq-heading" className="text-sm font-semibold text-neutral-900">
        What we know and don&rsquo;t know
      </h2>
      <ul className="mt-3 space-y-2.5">
        {notices.map((n, i) => (
          <li key={`${n.code}-${i}`} className="flex gap-2.5 text-sm">
            <span
              aria-hidden
              className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                n.severity === 'warning' ? 'bg-amber-500' : 'bg-neutral-300'
              }`}
            />
            <span className="text-neutral-700">
              <span className="sr-only">{n.severity === 'warning' ? 'Warning: ' : 'Note: '}</span>
              {n.message}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
