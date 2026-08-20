'use client';

import { useMemo, useState } from 'react';
import type { ViolationRecord } from '@aptscore/contracts';
import { CATEGORY_LABEL, CLASS_LABEL } from '../../lib/format';

const PAGE_SIZE = 25;

/**
 * Every row links to its source record. This is the trust proposition: a scored
 * report nobody can verify is worth nothing, and a negative claim about a named
 * building had better be checkable.
 *
 * Paginated rather than truncated. A heavy building can carry several hundred
 * violations; rendering them all makes the page unusable and cutting the list
 * off hides records the reader may specifically be looking for. Filters come
 * first so that finding "the open Class C ones" does not mean paging through
 * closed paint citations.
 */
export function ViolationsTable({
  violations, title, emptyMessage, totalOnFile,
}: {
  violations: ViolationRecord[];
  title: string;
  emptyMessage: string;
  /** Total on file, when more exist than were returned. */
  totalOnFile?: number;
}) {
  const headingId = `vt-${title.replace(/\W+/g, '-').toLowerCase()}`;
  const [openOnly, setOpenOnly] = useState(false);
  const [page, setPage] = useState(0);

  const filtered = useMemo(
    () => (openOnly ? violations.filter((v) => v.outcome === 'open') : violations),
    [violations, openOnly],
  );

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const rows = filtered.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);
  const openCount = useMemo(
    () => violations.filter((v) => v.outcome === 'open').length,
    [violations],
  );

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden rounded-sm border border-rule bg-paper-raised shadow-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-6 py-4">
        <h2 id={headingId} className="font-display text-xl">{title}</h2>
        <div className="flex items-center gap-3">
          {openCount > 0 && (
            <button
              type="button"
              onClick={() => { setOpenOnly((v) => !v); setPage(0); }}
              aria-pressed={openOnly}
              className={`rounded-sm border px-3 py-1 text-xs font-medium transition-colors
                ${openOnly
                  ? 'border-signal bg-signal text-paper'
                  : 'border-rule text-ink-soft hover:border-ink hover:text-ink'}`}
            >
              Open only · {openCount}
            </button>
          )}
          <span className="font-mono text-sm text-ink-faint">
            {filtered.length.toLocaleString()}
          </span>
        </div>
      </div>

      {totalOnFile !== undefined && totalOnFile > violations.length && (
        <p className="border-b border-rule bg-paper-sunk/50 px-6 py-2.5 text-xs text-ink-soft">
          Showing the {violations.length.toLocaleString()} most recent of{' '}
          {totalOnFile.toLocaleString()} on file. Older records are on{' '}
          <a
            href="https://hpdonline.nyc.gov"
            target="_blank"
            rel="noreferrer"
            className="underline decoration-rule underline-offset-2 hover:decoration-ink"
          >
            HPD Online
          </a>.
        </p>
      )}

      {filtered.length === 0 ? (
        <p className="px-6 py-6 text-sm text-ink-soft">
          {openOnly ? 'None of the violations on file are still open.' : emptyMessage}
        </p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rule text-left">
                <tr>
                  <th scope="col" className="eyebrow px-6 py-2.5">Issued</th>
                  <th scope="col" className="eyebrow px-6 py-2.5">Class</th>
                  <th scope="col" className="eyebrow px-6 py-2.5">Category</th>
                  <th scope="col" className="eyebrow px-6 py-2.5">Apt</th>
                  <th scope="col" className="eyebrow px-6 py-2.5">Status</th>
                  <th scope="col" className="eyebrow px-6 py-2.5">Description</th>
                  <th scope="col" className="eyebrow px-6 py-2.5">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {rows.map((v) => (
                  <tr key={v.violationId} className="align-top">
                    <td className="whitespace-nowrap px-6 py-3 font-mono text-xs text-ink-soft">
                      {v.issuedDate || '—'}
                    </td>
                    <td className="px-6 py-3">
                      <span
                        title={CLASS_LABEL[v.violationClass]}
                        className={`inline-block rounded px-1.5 py-0.5 text-xs font-semibold ${
                          v.violationClass === 'C' ? 'bg-signal-soft text-signal'
                            : v.violationClass === 'B' ? 'bg-caution-soft text-caution'
                              : 'bg-paper-sunk text-ink-soft'
                        }`}
                      >
                        {v.violationClass}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-6 py-3">
                      {CATEGORY_LABEL[v.category] ?? v.category}
                    </td>
                    <td className="whitespace-nowrap px-6 py-3 font-mono text-xs text-ink-soft">
                      {v.apartment ?? <span className="text-ink-faint">building</span>}
                    </td>
                    <td className="whitespace-nowrap px-6 py-3">
                      {/* HPD's own status text, verbatim. We report the record. */}
                      <span className={v.outcome === 'open' ? 'font-medium text-signal' : 'text-ink-soft'}>
                        {v.status || v.outcome}
                      </span>
                    </td>
                    <td className="max-w-md px-6 py-3 text-ink-soft">
                      <span className="line-clamp-3">{v.description}</span>
                    </td>
                    <td className="whitespace-nowrap px-6 py-3">
                      <a
                        href={v.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="underline decoration-rule underline-offset-4 hover:decoration-ink"
                      >
                        HPD
                        <span className="sr-only"> record for violation {v.violationId}</span>
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pageCount > 1 && (
            <nav
              aria-label={`${title} pages`}
              className="flex items-center justify-between gap-4 border-t border-rule px-6 py-3"
            >
              <button
                type="button"
                onClick={() => setPage(current - 1)}
                disabled={current === 0}
                className="rounded-sm border border-rule px-3 py-1.5 text-sm transition-colors
                           hover:border-ink disabled:cursor-not-allowed disabled:opacity-40
                           disabled:hover:border-rule"
              >
                ← Newer
              </button>
              <span className="font-mono text-xs text-ink-faint" aria-live="polite">
                {(current * PAGE_SIZE + 1).toLocaleString()}–
                {Math.min((current + 1) * PAGE_SIZE, filtered.length).toLocaleString()}
                {' of '}{filtered.length.toLocaleString()}
              </span>
              <button
                type="button"
                onClick={() => setPage(current + 1)}
                disabled={current >= pageCount - 1}
                className="rounded-sm border border-rule px-3 py-1.5 text-sm transition-colors
                           hover:border-ink disabled:cursor-not-allowed disabled:opacity-40
                           disabled:hover:border-rule"
              >
                Older →
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
