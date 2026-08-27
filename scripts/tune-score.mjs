#!/usr/bin/env node
/**
 * THREE EXPERIMENTS THE BACKTEST MADE POSSIBLE.
 *
 * backtest-score.mjs found that on buildings which already carry a record --
 * the population where discrimination is actually hard -- the shipped weighting
 * loses to counting open hazardous violations per unit, 0.734 to 0.743, in four
 * cohorts out of five. The suspected cause: statusMult gives a closed violation
 * 1.0 to 1.5 against an open one's 3.0, so a long tail of *resolved* history
 * piles up load without carrying any present risk, and what predicts the next
 * citation is the unresolved condition sitting there now.
 *
 * This sweeps the two constants that would cause that -- the closed-outcome
 * multipliers and the recency half-life -- and reports what each does to AUC.
 *
 * HOW IT STAYS AFFORDABLE. The weight of a violation factorises:
 *
 *     catWeight x classMult x decay(half_life) x statusMult[outcome]
 *
 * Only the last term changes when statusMult changes, so the database is asked
 * once per (cohort, half-life) for the sum of the first three grouped by the
 * building's as-of status. Every candidate statusMult vector is then a linear
 * combination of four numbers per building, evaluated in memory. That turns a
 * grid that would have been hundreds of full scans into fifteen.
 *
 * TUNE ON THREE COHORTS, CONFIRM ON FIVE. 2022-2024 decide; 2021 and 2025 are
 * held out and only ever reported. A constant chosen on all five and then
 * praised for its performance on all five has been fitted to its own test.
 *
 *   DATABASE_URL=... node scripts/tune-score.mjs
 */
import pg from 'pg';

const TUNE = ['2022-01-01', '2023-01-01', '2024-01-01'];
const HELD_OUT = ['2021-01-01', '2025-01-01'];
const ALL = [...HELD_OUT.slice(0, 1), ...TUNE, ...HELD_OUT.slice(1)];
const HORIZON_DAYS = 365;
const HALF_LIVES = [0.75, 1.0, 2.0];

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');

/**
 * Per building, as of the cohort date: the decayed category-and-class weight
 * summed within each status bucket, plus the label and the plain baseline.
 */
const PANEL_SQL = `
WITH params AS (
  SELECT
    $3::numeric AS half_life,
    (SELECT value FROM aptscore.scoring_scalar WHERE key = 'lookbackYears') AS lookback,
    (SELECT value FROM aptscore.scoring_scalar WHERE key = 'minUnitsForNormalization') AS min_units
),
asof AS (
  SELECT v.bbl, v.category, v.violation_class, v.issued_date,
    CASE
      WHEN v.outcome = 'dismissed' THEN 'dismissed'
      WHEN v.closed_on IS NULL OR v.closed_on > $1::date THEN 'open'
      WHEN v.deadline IS NOT NULL AND v.closed_on > v.deadline THEN 'closedLate'
      ELSE 'closedOnTime'
    END AS st
  FROM aptscore.violation_scored v, params p
  WHERE v.issued_date IS NOT NULL
    AND v.issued_date < $1::date
    AND v.issued_date >= $1::date - (p.lookback || ' years')::interval
),
w AS (
  SELECT a.bbl, a.st,
         SUM(COALESCE(cw.weight, (SELECT weight FROM aptscore.scoring_category_weight
                                   WHERE category = 'other'))
             * COALESCE(cm.mult, 1)
             * power(0.5, (($1::date - a.issued_date)::numeric / 365.2425) / p.half_life)
            ) AS wsum,
         COUNT(*) FILTER (WHERE a.st = 'open' AND a.violation_class IN ('B','C')) AS open_haz
  FROM asof a
  LEFT JOIN aptscore.scoring_category_weight cw ON cw.category = a.category
  LEFT JOIN aptscore.scoring_class_mult      cm ON cm.violation_class = a.violation_class
  CROSS JOIN params p
  GROUP BY a.bbl, a.st, p.half_life
),
rolled AS (
  SELECT bbl,
         SUM(wsum) FILTER (WHERE st = 'open')         AS w_open,
         SUM(wsum) FILTER (WHERE st = 'closedLate')   AS w_late,
         SUM(wsum) FILTER (WHERE st = 'closedOnTime') AS w_ontime,
         SUM(open_haz)                                AS open_haz
  FROM w GROUP BY bbl
),
outcomes AS (
  SELECT DISTINCT bbl FROM aptscore.violation_scored
  WHERE issued_date >= $1::date
    AND issued_date <  $1::date + ($2 || ' days')::interval
    AND violation_class IN ('B','C')
)
SELECT
  GREATEST(bm.unit_count_effective, p.min_units)::float8 AS units,
  COALESCE(r.w_open, 0)::float8   AS w_open,
  COALESCE(r.w_late, 0)::float8   AS w_late,
  COALESCE(r.w_ontime, 0)::float8 AS w_ontime,
  COALESCE(r.open_haz, 0)::float8 AS open_haz,
  (o.bbl IS NOT NULL)::int        AS label,
  (r.bbl IS NOT NULL)::int        AS had_history
FROM aptscore.building_metrics bm
LEFT JOIN rolled   r ON r.bbl = bm.bbl
LEFT JOIN outcomes o ON o.bbl = bm.bbl
CROSS JOIN params p
WHERE bm.unit_count_effective IS NOT NULL AND bm.unit_count_effective > 0;
`;

/** Mann-Whitney AUC with average ranks for ties. Higher risk should mean label 1. */
function auc(rows, risk) {
  const pts = rows.map((r) => [risk(r), r.label]).sort((a, b) => a[0] - b[0]);
  let pos = 0;
  for (const [, l] of pts) pos += l;
  const neg = pts.length - pos;
  if (pos === 0 || neg === 0) return NaN;
  let sumRanksPos = 0;
  for (let i = 0; i < pts.length;) {
    let j = i;
    while (j < pts.length && pts[j][0] === pts[i][0]) j += 1;
    // Ranks are 1-based; every row in the tie group takes the group's average.
    const avg = (i + 1 + j) / 2;
    for (let k = i; k < j; k += 1) if (pts[k][1] === 1) sumRanksPos += avg;
    i = j;
  }
  return (sumRanksPos - (pos * (pos + 1)) / 2) / (pos * neg);
}

const pool = new pg.Pool({
  connectionString: url,
  ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: true },
  statement_timeout: 900_000,
  max: 2,
});

/** cohort -> half-life -> rows */
const panels = new Map();
for (const cohort of ALL) {
  panels.set(cohort, new Map());
  for (const hl of HALF_LIVES) {
    process.stdout.write(`\r  loading ${cohort} at half-life ${hl}   `);
    const { rows } = await pool.query(PANEL_SQL, [cohort, HORIZON_DAYS, hl]);
    panels.get(cohort).set(hl, rows);
  }
}
process.stdout.write('\r'.padEnd(60) + '\r');

/** load(statusMult) = (3*open + late*w_late + ontime*w_ontime) / units / (hl/ln2) */
function loadRisk(late, ontime, hl) {
  const scale = hl / Math.LN2;
  return (r) => (3 * r.w_open + late * r.w_late + ontime * r.w_ontime) / r.units / scale;
}

function evaluate(risk, cohorts, hl, historyOnly) {
  const out = [];
  for (const c of cohorts) {
    const rows = panels.get(c).get(hl).filter((r) => !historyOnly || r.had_history === 1);
    out.push(auc(rows, risk));
  }
  return out;
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

console.log('\nTuned on 2022-2024. 2021 and 2025 held out.\n');

for (const [popLabel, historyOnly] of [
  ['BUILDINGS THAT ALREADY HAVE A RECORD  (the hard population)', true],
  ['EVERY SCORED BUILDING', false],
]) {
  console.log(`── ${popLabel}`);
  console.log('   half-life  closedLate  closedOnTime    tuned     held-out');

  const results = [];
  for (const hl of HALF_LIVES) {
    for (const late of [1.5, 0.75, 0.25, 0]) {
      for (const ontime of [1.0, 0.5, 0.1, 0]) {
        if (ontime > late) continue; // fixing something late is never better than on time
        const risk = loadRisk(late, ontime, hl);
        results.push({
          hl, late, ontime,
          tuned: mean(evaluate(risk, TUNE, hl, historyOnly)),
          held: mean(evaluate(risk, HELD_OUT, hl, historyOnly)),
        });
      }
    }
  }
  results.sort((a, b) => b.tuned - a.tuned);

  const shipped = results.find((r) => r.hl === 2.0 && r.late === 1.5 && r.ontime === 1.0);
  const baseline = {
    tuned: mean(evaluate((r) => r.open_haz / r.units, TUNE, 2.0, historyOnly)),
    held: mean(evaluate((r) => r.open_haz / r.units, HELD_OUT, 2.0, historyOnly)),
  };

  for (const r of results.slice(0, 6)) {
    const mark = r === shipped ? '  <- shipped' : '';
    console.log(`   ${String(r.hl).padStart(9)}  ${String(r.late).padStart(10)}`
      + `  ${String(r.ontime).padStart(12)}    ${r.tuned.toFixed(3)}    ${r.held.toFixed(3)}${mark}`);
  }
  console.log(`   ${'shipped'.padStart(9)}  ${String(shipped.late).padStart(10)}`
    + `  ${String(shipped.ontime).padStart(12)}    ${shipped.tuned.toFixed(3)}    ${shipped.held.toFixed(3)}`);
  console.log(`   ${'baseline'.padStart(9)}  ${'open hazardous per unit'.padStart(26)}`
    + `    ${baseline.tuned.toFixed(3)}    ${baseline.held.toFixed(3)}\n`);
}

await pool.end();
