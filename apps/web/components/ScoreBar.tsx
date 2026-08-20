import type { ScoreResult } from '@aptscore/scoring';
import { CATEGORY_LABEL } from '../lib/format';

export function ScoreBar({ score }: { score: ScoreResult }) {
  const sub = score.subScores.buildingCondition;

  return (
    <section aria-labelledby="cond-heading" className="rounded-xl border border-neutral-200 bg-white p-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="cond-heading" className="text-sm font-semibold">Building condition</h2>
        <span className="text-sm tabular-nums text-neutral-600">
          {sub.value === null ? 'Not scored' : `${sub.value} / 100`}
        </span>
      </div>

      {sub.value !== null && (
        <div
          className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-neutral-200"
          role="meter"
          aria-valuenow={sub.value}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-labelledby="cond-heading"
        >
          <div
            className={`h-full rounded-full ${
              sub.value >= 80 ? 'bg-emerald-500' : sub.value >= 55 ? 'bg-amber-500' : 'bg-rose-500'
            }`}
            style={{ width: `${sub.value}%` }}
          />
        </div>
      )}

      <p className="mt-2.5 text-xs text-neutral-500">
        {/* Percentile normalization lands with NTA buckets in P1. Until then we
            say so, rather than implying a comparison we have not computed. */}
        Based on {sub.violationsConsidered.toLocaleString()} violation
        {sub.violationsConsidered === 1 ? '' : 's'} from the last 10 years, weighted by
        severity and recency. Neighborhood comparison is not available yet.
      </p>

      {sub.topContributors.length > 0 && (
        <div className="mt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            What weighs most
          </h3>
          <ul className="mt-2 space-y-1.5">
            {sub.topContributors.map((c) => (
              <li key={c.violationId} className="flex items-baseline justify-between gap-3 text-sm">
                <span className="text-neutral-700">
                  {CATEGORY_LABEL[c.category] ?? c.category} · Class {c.violationClass} ·{' '}
                  {c.issuedDate}
                  {c.outcome === 'open' && (
                    <span className="ml-1.5 font-medium text-rose-700">open</span>
                  )}
                </span>
                <span className="shrink-0 tabular-nums text-neutral-500">
                  {Math.round(c.share * 100)}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
