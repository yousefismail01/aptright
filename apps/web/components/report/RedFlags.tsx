import type { Report } from '@aptright/contracts';
import { CATEGORY_LABEL } from '../../lib/format';
import { formatOverrun } from './Deadline';

/**
 * Deal-breakers must never be averaged away by a composite score. A building
 * with a decent overall number and an open Class C mold violation leads with
 * the mold.
 */
export function RedFlags({ report }: { report: Report }) {
  // Aggregated on the server. This component used to iterate every violation to
  // produce a headline, which is why every report shipped its whole violation
  // list to the browser whether anyone opened the table or not.
  const summary = report.openHazardous;
  if (summary.count === 0) return null;

  // The headline count comes from building_metrics, which counts every open
  // violation. The rows are capped for page weight, so counting them instead
  // under-reports -- and put two different totals for the same thing on the
  // same screen, which is worse than either number alone.
  const total =
    (report.metrics?.openViolationsB ?? 0) + (report.metrics?.openViolationsC ?? 0) ||
    summary.count;
  const truncated = summary.truncated || total > summary.count;

  // The finding, rather than the count. The city set a correction deadline on
  // each of these; how many ran past it is a judgement HPD already made.
  //
  // Counted over `severe` and nothing wider. These numbers are presented as a
  // subset of the headline, so they have to be drawn from the same set: an
  // overdue count that includes Class A would print a bigger number than the
  // total it claims to be part of.


  return (
    <section
      aria-labelledby="redflags-heading"
      className="sheet sheet-tab sheet-tab-signal"
    >
      <div className="p-6">
      <p className="eyebrow">Open and hazardous</p>
      <h2 id="redflags-heading" className="font-display mt-1 text-2xl leading-tight">
        {total} violation{total === 1 ? '' : 's'} the city still lists as unresolved
      </h2>

      {/* The deadline finding leads, because it is the city's own standard and
          not a number we computed. */}
      {summary.overdue > 0 && (
        <p className="mt-3 text-[1.05rem] leading-snug">
          {summary.overdue === 1 && total === 1 ? (
            <>
              It has been open past the correction deadline HPD set for{' '}
              <strong className="font-record text-signal">
                {formatOverrun(summary.overdueMedianDays ?? 0).replace(' over', '')}
              </strong>.
            </>
          ) : (
            <>
              <strong className="font-record text-signal">{summary.overdue}</strong>
              {truncated ? ' of the ones shown' : ' of them'}{' '}
              {summary.overdue === 1 ? 'is' : 'are'} past the correction deadline HPD set, by a
              median of{' '}
              <strong className="font-record text-signal">
                {formatOverrun(summary.overdueMedianDays ?? 0).replace(' over', '')}
              </strong>.
            </>
          )}
        </p>
      )}

      <ul className="mt-4 flex flex-wrap gap-2">
        {summary.byCategory.map(({ category: cat, n }) => (
            <li
              key={cat}
              className="rounded-sm border border-rule bg-paper-sunk px-2.5 py-1 text-sm"
            >
              {CATEGORY_LABEL[cat] ?? cat}
              <span className="ml-1.5 font-record text-xs text-signal">{n}</span>
            </li>
        ))}
      </ul>

      {/* The comparison, not the count. 109 means nothing on its own; 109
          against a typical 3 is the whole story. */}
      {report.benchmarks?.openHazardous && (
        <p className="mt-4 text-[1.05rem] leading-snug">
          A typical {report.benchmarks.sizeBucketLabel.replace(/^buildings /, 'building ')} has{' '}
          <strong>{Math.round(report.benchmarks.openHazardous.median)}</strong>.
          {report.benchmarks.openHazardous.worseThanPct !== null && (
            <span className="text-ink-soft">
              {' '}This one has more than {report.benchmarks.openHazardous.worseThanPct}% of them.
            </span>
          )}
        </p>
      )}

      <p className="mt-4 text-sm text-ink-soft">
        {truncated
          ? `Breakdown covers the ${summary.count.toLocaleString()} most recent. `
          : ''}
        The oldest shown was issued <span className="font-record">{summary.oldestIssuedDate}</span> and
        remains open on HPD&rsquo;s records.
      </p>
      </div>
    </section>
  );
}
