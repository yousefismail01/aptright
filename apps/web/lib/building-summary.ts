import { SCORING_CONFIG } from '@aptscore/scoring';
import { query } from './db';

/**
 * The few figures needed to title a page and draw its preview card.
 *
 * Deliberately not the full report: metadata and the social image are generated
 * on every request for a shared link, and neither needs violation rows,
 * portfolios or transit. This is one indexed query.
 */
export interface BuildingSummary {
  bbl: string;
  address: string | null;
  score: number | null;
  headline: string;
  openHazardous: number;
  medianOpen: number | null;
  cureRate: number | null;
  stabilizedUnits: number | null;
  worseThanPct: number | null;
  nta: string | null;
  unitCount: number | null;
  yearBuilt: number | null;
}

export async function buildingSummary(bbl: string): Promise<BuildingSummary | null> {
  if (!/^\d{10}$/.test(bbl)) return null;

  const [r] = await query<{
    address: string | null; nta: string | null;
    open_b: number; open_c: number; cure_rate: string | null;
    worse_than_pct_nta: number | null; unit_count_effective: number | null;
    year_built: number | null; weighted_load: string | null;
    stabilized: number | null; median_open: string | null;
  }>(
    `SELECT bm.address, bm.nta,
            bm.open_violations_b AS open_b, bm.open_violations_c AS open_c,
            bm.cure_rate, bm.worse_than_pct_nta, bm.unit_count_effective,
            bm.year_built, bm.weighted_load,
            rs.latest_units AS stabilized,
            (SELECT median FROM aptscore.benchmarks
              WHERE metric = 'open_hazardous'
                AND bucket = aptscore.size_bucket(bm.unit_count_effective)) AS median_open
       FROM aptscore.building_metrics bm
       LEFT JOIN aptscore.rent_stabilization rs ON rs.bbl = bm.bbl
      WHERE bm.bbl = $1`,
    [bbl],
  );
  if (!r) return null;

  const openHazardous = Number(r.open_b) + Number(r.open_c);
  const load = r.weighted_load === null ? null : Number(r.weighted_load);
  // Mirrors packages/scoring so the card and the report agree.
  // Mirrors packages/scoring, reading the same constant rather than repeating
  // it. A literal 5.2 lived here and would have silently disagreed with the
  // report the moment the curve was recalibrated -- the card and the page
  // showing two different scores for one building.
  const score = load === null
    ? null
    : Math.round(100 * Math.pow(1 + load, -1 / SCORING_CONFIG.loadCurveK));

  const headline =
    score === null ? 'No record on file'
      : score >= 75 && openHazardous === 0 ? 'Nothing here should stop you'
        : score >= 50 ? 'Worth seeing, with questions'
          : 'Go in with your eyes open';

  return {
    bbl,
    address: r.address,
    score,
    headline,
    openHazardous,
    medianOpen: r.median_open === null ? null : Number(r.median_open),
    cureRate: r.cure_rate === null ? null : Number(r.cure_rate),
    stabilizedUnits: r.stabilized === null ? null : Number(r.stabilized),
    worseThanPct: r.worse_than_pct_nta === null ? null : Number(r.worse_than_pct_nta),
    nta: r.nta,
    unitCount: r.unit_count_effective === null ? null : Number(r.unit_count_effective),
    yearBuilt: r.year_built === null ? null : Number(r.year_built),
  };
}
