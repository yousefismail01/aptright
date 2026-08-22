'use client';

import { useEffect, useMemo, useState } from 'react';
import type { ViolationRecord } from '@aptscore/contracts';
import { CATEGORY_LABEL, CLASS_LABEL, violationSourceUrl } from '../../lib/format';
import { DeadlineBar, deadlineOf } from './Deadline';

const PAGE_SIZE = 25;

type StatusFilter = 'all' | 'open' | 'closed' | 'overdue';
type Sort = 'newest' | 'oldest' | 'severity' | 'overdue';

const SEVERITY: Record<string, number> = { C: 3, B: 2, A: 1, I: 0 };

/**
 * HPD writes statuses in shouty caps ("VIOLATION WILL BE REINSPECTED"). We keep
 * the wording exactly as the city recorded it and only ease the casing, so the
 * column reads as prose instead of a wall of capitals.
 */
function sentenceCase(text: string) {
  const t = text.trim();
  if (!t) return t;
  if (t !== t.toUpperCase()) return t;
  return t.charAt(0) + t.slice(1).toLowerCase();
}

/** Apartment labels sort the way a person reads them: 2A before 10A. */
function compareApartments(a: string, b: string) {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

/**
 * Every row links to its source record. This is the trust proposition: a scored
 * report nobody can verify is worth nothing, and a negative claim about a named
 * building had better be checkable.
 *
 * The table holds five columns and never scrolls sideways. Issue date and
 * apartment fold into the description cell on narrow screens rather than
 * pushing the row off the edge, because a column you have to scroll to reach
 * is a column nobody reads.
 *
 * Filters come before pagination. Someone reading this is usually looking for
 * one specific thing: their own apartment, or the open Class C ones. Making
 * them page through closed paint citations to find it wastes the record.
 */
export function ViolationsTable({
  violations, title, emptyMessage, totalOnFile, dismissed,
}: {
  violations: ViolationRecord[];
  title: string;
  emptyMessage: string;
  /** Total on file, when more exist than were returned. */
  totalOnFile?: number;
  /**
   * Violations the city withdrew, which are counted but not listed. Saying so
   * is more honest than either hiding them silently or showing them as
   * "Closed", which is how they used to read: like repairs that were made.
   */
  dismissed?: number | null;
}) {
  const headingId = `vt-${title.replace(/\W+/g, '-').toLowerCase()}`;
  const [query, setQuery] = useState('');
  const [apartment, setApartment] = useState('all');
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [klass, setKlass] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>('newest');
  const [page, setPage] = useState(0);

  // Options come from the records actually present, so the menus never offer a
  // filter that returns nothing.
  const apartments = useMemo(() => {
    const seen = new Set<string>();
    for (const v of violations) if (v.apartment) seen.add(v.apartment);
    return [...seen].sort(compareApartments);
  }, [violations]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const v of violations) counts.set(v.category, (counts.get(v.category) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [violations]);

  const classes = useMemo(() => {
    const counts = new Map<string, number>();
    for (const v of violations) counts.set(v.violationClass, (counts.get(v.violationClass) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => (SEVERITY[b[0]] ?? 0) - (SEVERITY[a[0]] ?? 0));
  }, [violations]);

  const hasBuildingWide = useMemo(() => violations.some((v) => !v.apartment), [violations]);
  const openCount = useMemo(
    () => violations.filter((v) => v.outcome === 'open').length,
    [violations],
  );
  const overdueCount = useMemo(
    () => violations.filter((v) => deadlineOf(v).state === 'overdue').length,
    [violations],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = violations.filter((v) => {
      if (status === 'open' && v.outcome !== 'open') return false;
      if (status === 'closed' && v.outcome === 'open') return false;
      if (status === 'overdue' && deadlineOf(v).state !== 'overdue') return false;
      if (klass && v.violationClass !== klass) return false;
      if (category !== 'all' && v.category !== category) return false;
      if (apartment === 'building' && v.apartment) return false;
      if (apartment !== 'all' && apartment !== 'building' && v.apartment !== apartment) return false;
      if (!q) return true;
      const hay = [
        v.description,
        CATEGORY_LABEL[v.category] ?? v.category,
        v.apartment ?? 'building-wide',
        v.status,
        v.issuedDate,
        String(v.violationId),
      ].join(' ').toLowerCase();
      return hay.includes(q);
    });

    const sorted = [...rows];
    if (sort === 'oldest') {
      sorted.sort((a, b) => (a.issuedDate ?? '').localeCompare(b.issuedDate ?? ''));
    } else if (sort === 'overdue') {
      // Furthest past the city's deadline first. This is the order a reader
      // asking "what has this landlord been ignoring?" actually wants.
      sorted.sort((a, b) => (deadlineOf(b).daysOver ?? -1) - (deadlineOf(a).daysOver ?? -1));
    } else if (sort === 'severity') {
      // Open before closed at equal class: an unresolved Class C is the thing
      // you actually need to see first.
      sorted.sort((a, b) =>
        (SEVERITY[b.violationClass] ?? 0) - (SEVERITY[a.violationClass] ?? 0)
        || Number(b.outcome === 'open') - Number(a.outcome === 'open')
        || (b.issuedDate ?? '').localeCompare(a.issuedDate ?? ''));
    } else {
      sorted.sort((a, b) => (b.issuedDate ?? '').localeCompare(a.issuedDate ?? ''));
    }
    return sorted;
  }, [violations, query, apartment, category, status, klass, sort]);

  // Any narrowing invalidates the page you were on.
  useEffect(() => { setPage(0); }, [query, apartment, category, status, klass, sort]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const rows = filtered.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);

  const isFiltered = Boolean(query) || apartment !== 'all' || category !== 'all'
    || status !== 'all' || klass !== null;

  function clearAll() {
    setQuery(''); setApartment('all'); setCategory('all'); setStatus('all'); setKlass(null);
  }

  // Controls read as inset: a well is where you put something in.
  const selectClass = 'h-8 rounded-sm border border-rule bg-paper-well px-2 text-xs '
    + 'text-ink-soft transition-colors hover:border-rule-strong focus:border-ink focus:outline-none';

  return (
    <section
      aria-labelledby={headingId}
      className="bg-paper-raised"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule px-4 py-3">
        <h2 id={headingId} className="font-display text-lg">{title}</h2>
        <span className="font-record text-xs text-ink-faint" aria-live="polite">
          {isFiltered
            ? `${filtered.length.toLocaleString()} of ${violations.length.toLocaleString()}`
            : `${violations.length.toLocaleString()} records`}
        </span>
      </div>

      {/* Toolbar. Search first because it is what people reach for. */}
      <div className="flex flex-wrap items-center gap-2 border-b border-rule bg-paper-sunk px-4 py-3">
        <label className="relative flex-1 basis-56">
          <span className="sr-only">Search {title}</span>
          <svg
            aria-hidden="true" viewBox="0 0 16 16"
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint"
          >
            <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M10.5 10.5 14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search apartment, text, date"
            className="h-8 w-full rounded-sm border border-rule bg-paper-well pl-8 pr-2 text-xs
                       text-ink placeholder:text-ink-mute transition-colors
                       hover:border-rule-strong focus:border-ink focus:outline-none"
          />
        </label>

        {(apartments.length > 0 || hasBuildingWide) && (
          <label>
            <span className="sr-only">Apartment</span>
            <select
              value={apartment}
              onChange={(e) => setApartment(e.target.value)}
              className={selectClass}
            >
              <option value="all">All apartments</option>
              {hasBuildingWide && <option value="building">Building-wide</option>}
              {apartments.map((a) => <option key={a} value={a}>Apt {a}</option>)}
            </select>
          </label>
        )}

        {categories.length > 1 && (
          <label>
            <span className="sr-only">Category</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className={selectClass}
            >
              <option value="all">All categories</option>
              {categories.map(([c, n]) => (
                <option key={c} value={c}>{CATEGORY_LABEL[c] ?? c} ({n})</option>
              ))}
            </select>
          </label>
        )}

        <label>
          <span className="sr-only">Sort</span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
            className={selectClass}
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="severity">Most serious first</option>
            <option value="overdue">Longest overdue first</option>
          </select>
        </label>

        {/* Status and class are the two filters worth a single click. */}
        {openCount > 0 && (
          <div className="flex overflow-hidden rounded-lg border border-rule" role="group" aria-label="Status">
            {([['all', 'All'], ['open', 'Open'],
              ...(overdueCount > 0 ? [['overdue', 'Overdue'] as const] : []),
              ['closed', 'Closed']] as const).map(([v, label]) => (
              <button
                key={v}
                type="button"
                onClick={() => setStatus(v)}
                aria-pressed={status === v}
                className={`h-8 px-2.5 text-xs transition-colors ${
                  status === v
                    ? 'bg-ink text-paper'
                    : 'bg-paper-raised text-ink-soft hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {classes.length > 1 && (
          <div className="flex gap-1" role="group" aria-label="Violation class">
            {classes.map(([c, n]) => (
              <button
                key={c}
                type="button"
                title={CLASS_LABEL[c]}
                onClick={() => setKlass(klass === c ? null : c)}
                aria-pressed={klass === c}
                className={`h-8 rounded-sm border px-2 text-xs font-medium transition-colors ${
                  klass === c
                    ? 'border-ink bg-ink text-paper'
                    : 'border-rule text-ink-soft hover:border-rule-strong hover:text-ink'
                }`}
              >
                {c} <span className="font-record opacity-60">{n}</span>
              </button>
            ))}
          </div>
        )}

        {isFiltered && (
          <button
            type="button"
            onClick={clearAll}
            className="h-8 px-1 text-xs text-ink-soft underline decoration-rule
                       underline-offset-4 hover:text-ink hover:decoration-ink"
          >
            Clear
          </button>
        )}
      </div>

      {dismissed !== null && dismissed !== undefined && dismissed > 0 && (
        <p className="border-b border-rule px-4 py-2.5 text-xs text-ink-soft">
          <span className="font-record">{dismissed.toLocaleString()}</span> further
          {dismissed === 1 ? ' violation was' : ' violations were'} dismissed by the city and
          {dismissed === 1 ? ' is' : ' are'} not listed here. A dismissal means HPD withdrew the
          violation, so it is neither a repair nor a mark against the building.
        </p>
      )}

      {totalOnFile !== undefined && totalOnFile > violations.length && (
        <p className="border-b border-rule px-4 py-2.5 text-xs text-ink-soft">
          Showing the {violations.length.toLocaleString()} most recent of{' '}
          {totalOnFile.toLocaleString()} on file. Older ones live on{' '}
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
        <p className="px-4 py-6 text-sm text-ink-soft">
          {isFiltered ? (
            <>
              Nothing matches those filters.{' '}
              <button
                type="button"
                onClick={clearAll}
                className="underline decoration-rule underline-offset-4 transition-colors
                           hover:text-ink hover:decoration-ink"
              >
                Show everything
              </button>
            </>
          ) : emptyMessage}
        </p>
      ) : (
        <>
          <table className="w-full table-fixed text-left text-sm">
            <thead className="border-b border-rule bg-paper-sunk">
              <tr>
                <th scope="col" className="w-12 px-4 py-2.5">
                  <span className="sr-only">Violation class</span>
                </th>
                <th scope="col" className="eyebrow py-2.5 pr-4">Violation</th>
                <th scope="col" className="eyebrow hidden w-24 py-2.5 pr-4 sm:table-cell">Apt</th>
                <th scope="col" className="eyebrow hidden w-28 py-2.5 pr-4 md:table-cell">Issued</th>
                <th scope="col" className="eyebrow w-40 py-2.5 pr-4">Standing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule-soft">
              {rows.map((v) => (
                <tr key={v.violationId} className="align-top">
                  <td className="px-4 py-3">
                    <span
                      title={CLASS_LABEL[v.violationClass]}
                      className={`inline-block rounded px-1.5 py-0.5 text-xs font-semibold ${
                        v.violationClass === 'C' ? 'bg-signal-soft text-signal'
                          : v.violationClass === 'B' ? 'bg-caution-soft text-caution'
                            : v.violationClass === 'I' ? 'bg-note-soft text-note'
                              : 'bg-paper-sunk text-ink-soft'
                      }`}
                    >
                      {v.violationClass}
                    </span>
                  </td>
                  <td className="py-3 pr-4">
                    <a
                      href={violationSourceUrl(v)}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium underline decoration-rule underline-offset-4 hover:decoration-ink"
                    >
                      {CATEGORY_LABEL[v.category] ?? v.category}
                      <span className="sr-only">, open HPD record for violation {v.violationId}</span>
                    </a>
                    <p className="line-clamp-2 text-ink-soft">{v.description}</p>
                    {/* What the hidden columns would have said, on narrow screens. */}
                    <p className="mt-0.5 font-record text-xs text-ink-faint md:hidden">
                      <span className="sm:hidden">
                        {v.apartment ? `Apt ${v.apartment}` : 'Building-wide'} ·{' '}
                      </span>
                      {v.issuedDate || 'no date'}
                    </p>
                  </td>
                  <td className="hidden py-3 pr-4 font-record text-xs text-ink-soft sm:table-cell">
                    {v.apartment ?? <span className="text-ink-faint">building</span>}
                  </td>
                  <td className="hidden py-3 pr-4 font-record text-xs text-ink-soft md:table-cell">
                    {v.issuedDate || 'no date'}
                  </td>
                  <td className="py-3 pr-4">
                    {/* Open or not, then the city's clock, then HPD's own words.
                        Three tiers of decreasing abstraction, and the record
                        stays verbatim at the bottom of them. */}
                    <span className={v.outcome === 'open' ? 'font-medium text-signal' : 'text-ink-soft'}>
                      {v.outcome === 'open' ? 'Open' : 'Closed'}
                    </span>
                    <div className="mt-1"><DeadlineBar violation={v} /></div>
                    {v.status && (
                      <p className="mt-1 text-xs leading-snug text-ink-faint" title={v.status}>
                        {sentenceCase(v.status)}
                      </p>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {pageCount > 1 && (
            <nav
              aria-label={`${title} pages`}
              className="flex items-center justify-between gap-4 border-t border-rule px-4 py-3"
            >
              <button
                type="button"
                onClick={() => setPage(current - 1)}
                disabled={current === 0}
                className="rounded-sm border border-rule px-3 py-1.5 text-sm transition-colors
                           hover:border-rule-strong disabled:cursor-not-allowed disabled:opacity-40
                           disabled:hover:border-rule"
              >
                ← Back
              </button>
              <span className="font-record text-xs text-ink-faint" aria-live="polite">
                {(current * PAGE_SIZE + 1).toLocaleString()} to{' '}
                {Math.min((current + 1) * PAGE_SIZE, filtered.length).toLocaleString()}
                {' of '}{filtered.length.toLocaleString()}
              </span>
              <button
                type="button"
                onClick={() => setPage(current + 1)}
                disabled={current >= pageCount - 1}
                className="rounded-sm border border-rule px-3 py-1.5 text-sm transition-colors
                           hover:border-rule-strong disabled:cursor-not-allowed disabled:opacity-40
                           disabled:hover:border-rule"
              >
                Next →
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
