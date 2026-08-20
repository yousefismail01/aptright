import type { DatasetVersion } from '@aptscore/contracts';

/** Non-negotiable: every dataset, with the date it was last refreshed. */
export function Sources({ sources }: { sources: DatasetVersion[] }) {
  return (
    <section aria-labelledby="sources-heading" className="rounded-xl border border-neutral-200 bg-white p-5">
      <h2 id="sources-heading" className="text-sm font-semibold">Sources &amp; freshness</h2>
      {sources.length === 0 ? (
        <p className="mt-2 text-sm text-neutral-500">No datasets are currently loaded.</p>
      ) : (
        <ul className="mt-3 space-y-2 text-sm">
          {sources.map((s) => (
            <li key={s.dataset} className="flex flex-wrap items-baseline justify-between gap-2">
              <a
                href={s.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-neutral-900 underline underline-offset-2 hover:no-underline"
              >
                {s.dataset}
              </a>
              <span className="text-neutral-500">
                {s.rowCount.toLocaleString()} records · loaded {s.loadedAt.slice(0, 10)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs leading-relaxed text-neutral-500">
        AptScore reports what public records say, with the dates they say it. It does not assess
        landlords, and it is not legal advice. Records can be incomplete or out of date — check
        HPD Online before making a decision.
      </p>
    </section>
  );
}
