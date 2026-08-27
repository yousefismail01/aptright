import type { Benchmarks } from '@aptright/contracts';
import { query } from './db';

const BUCKET_LABEL: Record<string, string> = {
  small: 'buildings under 6 apartments',
  medium: 'buildings of 6 to 19 apartments',
  large: 'buildings of 20 to 49 apartments',
  xlarge: 'buildings of 50 or more apartments',
  unknown: 'comparable buildings',
};

/**
 * Reference values for a building of this size.
 *
 * Rank is computed against real peers rather than against a number we invented,
 * which matters most for the repair rate: 43% of buildings fix nothing on time,
 * so a rate that reads as terrible in isolation is frequently above average.
 */
export async function benchmarksFor(
  unitCount: number | null,
  openHazardous: number,
  cureRate: number | null,
): Promise<Benchmarks | null> {
  const [bucketRow] = await query<{ b: string }>(
    `SELECT aptscore.size_bucket($1::int) AS b`, [unitCount],
  );
  const bucket = bucketRow?.b ?? 'unknown';

  const rows = await query<{ metric: string; median: string; sample: number }>(
    `SELECT metric, median, sample FROM aptscore.benchmarks WHERE bucket = $1`,
    [bucket],
  );
  if (rows.length === 0) return null;

  const byMetric = Object.fromEntries(rows.map((r) => [r.metric, r]));

  // Rank against peers, computed live so it reflects the same corpus the
  // medians came from.
  const [rank] = await query<{ open_pct: number | null; cure_pct: number | null }>(
    `SELECT
       (SELECT round(100.0 * avg(CASE WHEN (open_violations_b + open_violations_c) < $2
                                      THEN 1 ELSE 0 END))
          FROM aptscore.building_metrics
         WHERE aptscore.size_bucket(unit_count_effective) = $1)::int AS open_pct,
       (SELECT round(100.0 * avg(CASE WHEN cure_rate > $3 THEN 1 ELSE 0 END))
          FROM aptscore.building_metrics
         WHERE aptscore.size_bucket(unit_count_effective) = $1
           AND cure_rate IS NOT NULL AND cure_rate_n >= 10)::int AS cure_pct`,
    [bucket, openHazardous, cureRate],
  );

  const open = byMetric['open_hazardous'];
  const cure = byMetric['cure_rate'];

  return {
    sizeBucketLabel: BUCKET_LABEL[bucket] ?? BUCKET_LABEL['unknown']!,
    openHazardous: open
      ? {
          median: Number(open.median),
          worseThanPct: rank?.open_pct === null || rank?.open_pct === undefined
            ? null : Number(rank.open_pct),
          sample: Number(open.sample),
        }
      : null,
    cureRate: cure && cureRate !== null
      ? {
          median: Number(cure.median),
          // For repair rate, "worse" means more buildings do better than this
          // one, so the share above it is the meaningful direction.
          worseThanPct: rank?.cure_pct === null || rank?.cure_pct === undefined
            ? null : Number(rank.cure_pct),
          sample: Number(cure.sample),
        }
      : null,
  };
}
