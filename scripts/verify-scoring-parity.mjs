#!/usr/bin/env node
/**
 * Assert the SQL weighted-load computation agrees with packages/scoring.
 *
 * The percentile a renter sees is produced in SQL; the score beside it is
 * produced in TypeScript. If those two ever disagree, the page contradicts
 * itself -- "43 out of 100" next to "worse than 12% of the neighbourhood" --
 * and nothing in either code path would notice. This compares both on real
 * buildings.
 */
import { createRequire } from 'node:module';
import pg from 'pg';

const require = createRequire(import.meta.url);
const { violationWeight, SCORING_CONFIG } = require('../packages/scoring/dist/index.js');

const url = process.env.DATABASE_URL;
const pool = new pg.Pool({
  connectionString: url,
  ssl: /localhost|127\.0\.0\.1/.test(url ?? '') ? false : { rejectUnauthorized: false },
});

const asOf = new Date().toISOString().slice(0, 10);
const effectiveYears = SCORING_CONFIG.recencyHalfLifeYears / Math.LN2;

const { rows: sample } = await pool.query(`
  SELECT bbl, unit_count_effective, weighted_load
  FROM aptscore.building_metrics
  WHERE weighted_load IS NOT NULL AND unit_count_effective > 0 AND total_violations_3yr > 0
  ORDER BY random() LIMIT 40`);

let worst = 0;
let checked = 0;
for (const b of sample) {
  const { rows: vs } = await pool.query(`
    SELECT category, violation_class, outcome, issued_date
    FROM aptscore.violation_scored
    WHERE bbl = $1 AND issued_date > $2::date - ($3 || ' years')::interval`,
    [b.bbl, asOf, SCORING_CONFIG.lookbackYears]);

  const total = vs.reduce((sum, v) => sum + violationWeight({
    violationId: 0,
    category: v.category,
    violationClass: v.violation_class,
    outcome: v.outcome,
    issuedDate: v.issued_date.toISOString().slice(0, 10),
    apartment: null,
    description: '',
  }, asOf), 0);

  // Must match what the API feeds the scorer: the corrected count.
  const units = Math.max(b.unit_count_effective, SCORING_CONFIG.minUnitsForNormalization);
  const ts = total / units / effectiveYears;
  const sql = Number(b.weighted_load);
  /*
   * RELATIVE ERROR ALONE CANNOT JUDGE A ROUNDED COLUMN.
   *
   * weighted_load is numeric(10,3), so what SQL stores is the true value
   * rounded to three decimals. At a load of 0.001 that rounding is worth up to
   * 50% relative error on its own, and the old floor of 0.001 was small enough
   * to let it through as a real disagreement.
   *
   * That did not matter while closedOnTime weighed 1.0, because almost nothing
   * sat near zero. After the retune 52% of the corpus is at exactly zero and a
   * further 15,415 buildings are under 0.05, so a random sample of forty now
   * fails or passes on the luck of the draw -- a data integrity audit caught it
   * flapping at 36.6% while the two models agreed to three decimal places.
   *
   * A check that flaps cannot tell you about a real divergence, which is the
   * only thing it exists for. So a disagreement has to be large BOTH ways:
   * more than 1% relative and more than half a storage step absolute. Rounding
   * can never produce the second, and a genuine model divergence always will.
   */
  const ROUNDING_STEP = 0.0005;             // half of numeric(10,3)'s last digit
  const absolute = Math.abs(ts - sql);
  const relative = absolute / Math.max(ts, sql, 1e-9);
  const drift = absolute <= ROUNDING_STEP ? 0 : relative;
  worst = Math.max(worst, drift);
  checked += 1;
}

console.log(`compared ${checked} buildings`);
console.log(`largest relative disagreement: ${(worst * 100).toFixed(4)}%`);
if (worst > 0.01) {
  console.error('\nFAIL: SQL and TypeScript disagree by more than 1%.');
  console.error('Run scripts/sync-scoring-weights.mjs, then refresh_weighted_load().');
  process.exitCode = 1;
} else {
  console.log('PASS: the percentile ranks buildings by the same quantity the score measures.');
}
await pool.end();
