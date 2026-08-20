import type { ScoreResult } from '@aptscore/scoring';
import { CATEGORY_LABEL } from '../../lib/format';

export function ScoreBar({
  score, nta, sampleSize,
}: { score: ScoreResult; nta?: string | null; sampleSize?: number | null }) {
  const sub = score.subScores.buildingCondition;
  const pct = sub.percentile;

  return (
    <section
      aria-labelledby="cond-heading"
      className="rounded-sm border border-rule bg-paper-raised p-6 shadow-card"
    >
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="cond-heading" className="font-display text-xl">Building condition</h2>
        <span className="font-mono text-sm text-ink-soft">
          {sub.value === null ? 'not scored' : `${sub.value}/100`}
        </span>
      </div>

      {sub.value !== null && (
        <div
          className="mt-3 h-2 w-full overflow-hidden rounded-full bg-paper-sunk"
          role="meter"
          aria-valuenow={sub.value}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-labelledby="cond-heading"
        >
          <div
            className="h-full rounded-full transition-[width] duration-700 ease-out"
            style={{
              width: `${sub.value}%`,
              background:
                sub.value >= 80 ? 'var(--good)' : sub.value >= 55 ? 'var(--caution)' : 'var(--signal)',
            }}
          />
        </div>
      )}

      {/* The comparison, not the number, is what a reader can act on. A score
          of 43 means nothing on its own; "heavier than 88% of buildings in
          Hamilton Heights" is a fact about the choice in front of them. */}
      {/* The extremes need their own words. "Heavier than 0% of buildings" is
          literally true of the 5,880 cleanest buildings in the city and reads
          like a broken template rather than the good news it is; "heavier than
          100%" has the same problem at the other end. */}
      {pct !== null && pct !== undefined && nta && (
        <p className="mt-4 text-[1.05rem] leading-snug">
          {pct === 0 ? (
            <>
              <strong className="text-good">No building in {nta} has a lighter record</strong>{' '}
              than this one.
            </>
          ) : pct === 100 ? (
            <>
              <strong className="text-signal">No building in {nta} has a heavier record</strong>{' '}
              than this one.
            </>
          ) : (
            <>
              Its record is{' '}
              <strong className={pct >= 75 ? 'text-signal' : pct >= 40 ? 'text-caution' : 'text-good'}>
                heavier than {pct}% of buildings
              </strong>{' '}
              in {nta}.
            </>
          )}
          {sampleSize ? (
            <span className="text-ink-faint"> Compared with {sampleSize.toLocaleString()} nearby.</span>
          ) : null}
        </p>
      )}

      <p className="mt-3 text-sm leading-relaxed text-ink-soft">
        Weighted by how serious each violation is, how recent, and whether it was ever fixed —
        then divided by the number of apartments, so a big building is not punished for being big.
        Based on {sub.violationsConsidered.toLocaleString()} violation
        {sub.violationsConsidered === 1 ? '' : 's'} from the last ten years.
      </p>

      {sub.topContributors.length > 0 && (
        <div className="mt-5 border-t border-rule pt-4">
          <p className="eyebrow">What weighs most</p>
          <ul className="mt-3 space-y-2">
            {sub.topContributors.map((c) => (
              <li key={c.violationId} className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0">
                  <span className="font-medium">{CATEGORY_LABEL[c.category] ?? c.category}</span>
                  <span className="text-ink-faint">
                    {' '}· Class {c.violationClass} · <span className="font-mono">{c.issuedDate}</span>
                  </span>
                  {c.outcome === 'open' && (
                    <span className="ml-1.5 font-medium text-signal">open</span>
                  )}
                </span>
                <span className="shrink-0 font-mono text-xs text-ink-faint">
                  {Math.round(c.share * 100)}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(pct === null || pct === undefined) && (
        <p className="eyebrow mt-5">
          Too few comparable buildings nearby to rank this one
        </p>
      )}
    </section>
  );
}
