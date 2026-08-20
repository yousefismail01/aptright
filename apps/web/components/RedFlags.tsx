import type { Report } from '@aptscore/contracts';
import { CATEGORY_LABEL } from '../lib/format';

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

  const byCategory = new Map<string, number>();
  for (const v of severe) byCategory.set(v.category, (byCategory.get(v.category) ?? 0) + 1);
  const oldest = severe.reduce((a, b) => (a.issuedDate <= b.issuedDate ? a : b));

  return (
    <section
      aria-labelledby="redflags-heading"
      className="rounded-xl border-2 border-rose-300 bg-rose-50 p-5"
    >
      <h2 id="redflags-heading" className="text-base font-semibold text-rose-900">
        {severe.length} open hazardous violation{severe.length === 1 ? '' : 's'} on record
      </h2>
      <ul className="mt-3 flex flex-wrap gap-2">
        {[...byCategory.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([cat, n]) => (
            <li
              key={cat}
              className="rounded-full border border-rose-300 bg-white px-3 py-1 text-sm font-medium text-rose-900"
            >
              {CATEGORY_LABEL[cat] ?? cat} · {n}
            </li>
          ))}
      </ul>
      <p className="mt-3 text-sm text-rose-900">
        The oldest was issued {oldest.issuedDate} and HPD still lists it as open.
      </p>
    </section>
  );
}
