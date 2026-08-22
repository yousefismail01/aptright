'use client';

import Link from 'next/link';
import { useShortlist } from '../../lib/shortlist';
import { entriesToHref } from '../../lib/compare-params';
import { SearchBox } from '../../components/SearchBox';

function tone(score: number | null) {
  if (score === null) return 'text-ink-faint';
  if (score >= 75) return 'text-good';
  if (score >= 50) return 'text-caution';
  return 'text-signal';
}

export function SavedView() {
  const { list, ready, remove } = useShortlist();

  const compareHref = entriesToHref(
    list.slice(0, 4).map((b) => ({ bbl: b.bbl, lat: 0, lon: 0, label: b.label })),
  );

  return (
    <main className="page py-10 md:py-14">
      <div className="max-w-3xl">
      <p className="eyebrow rise">Saved buildings</p>
      <h1 className="font-display mt-3 text-4xl leading-tight rise md:text-5xl">
        The places you are considering
      </h1>
      <p className="mt-4 max-w-measure leading-relaxed text-ink-soft">
        Kept in this browser only. No account, nothing sent anywhere, and it will still be here
        when you come back tomorrow.
      </p>

      {!ready ? (
        /* The list lives in localStorage, which is not readable until the
           browser has hydrated. Showing "nothing saved yet" during that gap
           tells someone with a full list that it is empty. */
        <ul className="mt-10 divide-y divide-rule-soft border-y border-rule" aria-hidden>
          {[0, 1, 2].map((i) => (
            <li key={i} className="flex items-center justify-between gap-4 py-4">
              <div className="min-w-0 flex-1 space-y-2">
                <div className="placeholder h-3.5 w-56" style={{ animationDelay: `${i * 110}ms` }} />
                <div className="placeholder placeholder-slow h-2.5 w-24" />
              </div>
              <div className="placeholder h-6 w-12 shrink-0" />
            </li>
          ))}
        </ul>
      ) : list.length === 0 ? (
        <div className="mt-10">
          <p className="rounded-sm border border-dashed border-rule bg-paper-sunk p-6 text-sm text-ink-soft">
            Nothing saved yet. Look up an address and press Save on the report.
          </p>
          <div className="mt-8 max-w-xl">
            <SearchBox />
          </div>
        </div>
      ) : (
        <>
          <ul className="mt-10 divide-y divide-rule-soft border-y border-rule">
            {list.map((b) => (
              <li key={b.bbl} className="flex items-center gap-4 py-4">
                <span className={`font-display w-12 shrink-0 text-2xl ${tone(b.score)}`}>
                  {b.score ?? '–'}
                </span>
                <Link href={`/b/${b.bbl}`} className="min-w-0 flex-1 group">
                  <span className="block truncate font-medium group-hover:underline">
                    {b.label}
                  </span>
                  <span className="font-mono text-xs text-ink-faint">BBL {b.bbl}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => remove(b.bbl)}
                  className="shrink-0 text-xs text-ink-faint underline underline-offset-2 hover:text-signal"
                >
                  remove
                </button>
              </li>
            ))}
          </ul>

          {list.length > 1 && (
            <Link
              href={compareHref}
              className="mt-6 inline-block rounded-lg bg-ink px-5 py-2.5 font-medium text-paper
                         transition-colors hover:border-ink"
            >
              Compare {Math.min(list.length, 4)} side by side
            </Link>
          )}

          <div className="mt-10 max-w-xl">
            <SearchBox />
          </div>
        </>
      )}
      </div>
    </main>
  );
}
