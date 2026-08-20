import type { Report } from '@aptscore/contracts';
import { CATEGORY_LABEL } from '../../lib/format';

/**
 * Deal-breakers must never be averaged away by a composite score. A building
 * with a decent overall number and an open Class C mold violation leads with
 * the mold.
 */
export function RedFlags({ report }: { report: Report }) {
  const severe = [...report.violations.unit, ...report.violations.building].filter(
    (v) => v.outcome === 'open' && (v.violationClass === 'B' || v.violationClass === 'C'),
  );
  if (severe.length === 0) return null;

  // The headline count comes from building_metrics, which counts every open
  // violation. The rows are capped for page weight, so counting them instead
  // under-reports -- and put two different totals for the same thing on the
  // same screen, which is worse than either number alone.
  const total =
    (report.metrics?.openViolationsB ?? 0) + (report.metrics?.openViolationsC ?? 0) ||
    severe.length;
  const truncated = total > severe.length;

  const byCategory = new Map<string, number>();
  for (const v of severe) byCategory.set(v.category, (byCategory.get(v.category) ?? 0) + 1);
  const oldest = severe.reduce((a, b) => (a.issuedDate <= b.issuedDate ? a : b));

  return (
    <section
      aria-labelledby="redflags-heading"
      className="rounded-sm border-2 border-signal bg-signal-soft p-6 shadow-card"
    >
      <p className="eyebrow !text-signal">Open and hazardous</p>
      <h2 id="redflags-heading" className="font-display mt-1 text-2xl leading-tight">
        {total} violation{total === 1 ? '' : 's'} the city still lists as unresolved
      </h2>

      <ul className="mt-4 flex flex-wrap gap-2">
        {[...byCategory.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([cat, n]) => (
            <li
              key={cat}
              className="rounded-full border border-signal/40 bg-paper-raised px-3 py-1 text-sm"
            >
              {CATEGORY_LABEL[cat] ?? cat}
              <span className="ml-1.5 font-mono text-xs text-signal">{n}</span>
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
          ? `Breakdown covers the ${severe.length.toLocaleString()} most recent. `
          : ''}
        The oldest shown was issued <span className="font-mono">{oldest.issuedDate}</span> and
        remains open on HPD&rsquo;s records.
      </p>
    </section>
  );
}
