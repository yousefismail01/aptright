import type { DatasetVersion } from '@aptscore/contracts';

/** Non-negotiable: every dataset, with the date it was last refreshed. */
export function Sources({ sources }: { sources: DatasetVersion[] }) {
  return (
    <section aria-labelledby="sources-heading" className="rounded-sm border border-rule bg-paper-raised p-6 shadow-card">
      <h2 id="sources-heading" className="font-display text-xl">Where this comes from</h2>
      {sources.length === 0 ? (
        <p className="mt-2 text-sm text-ink-faint">No datasets are currently loaded.</p>
      ) : (
        <ul className="mt-4 space-y-2.5 text-sm">
          {sources.map((s) => (
            <li key={s.dataset} className="flex flex-wrap items-baseline justify-between gap-2">
              <a
                href={s.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="font-medium underline decoration-rule underline-offset-4 hover:decoration-ink"
              >
                {s.dataset}
              </a>
              <span className="font-mono text-xs text-ink-faint">
                {s.rowCount.toLocaleString()} records · loaded {s.loadedAt.slice(0, 10)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-5 border-t border-rule pt-4 text-xs leading-relaxed text-ink-faint">
        AptRight reports what public records say, with the dates they say it. It does not assess
        landlords, and it is not legal advice. Records can be incomplete or out of date — check
        HPD Online before making a decision.
      </p>
    </section>
  );
}
