#!/usr/bin/env node
/**
 * Fit SCORING_CONFIG.loadScale to the real distribution of NYC buildings.
 *
 * WHY THIS EXISTS: score = 100 * exp(-load / loadScale) is meaningless until
 * loadScale is fitted. Pick it arbitrarily and every building scores 99, or
 * every building scores 3 -- either way the number looks authoritative and
 * carries no information. This script samples real buildings, computes each
 * one's weighted violation load with the actual scoring function, and reports
 * the scale that puts the median building at a target score.
 *
 * Usage: node scripts/calibrate.mjs [targetMedianScore]   (default 75)
 */
import { createRequire } from 'node:module';
import pg from 'pg';

const require = createRequire(import.meta.url);
const { violationWeight, SCORING_CONFIG } = require('../packages/scoring/dist/index.js');

const TARGET = Number(process.argv[2] ?? 75);
const SAMPLE = 4000;
const asOf = new Date().toISOString().slice(0, 10);

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL ?? 'postgres://127.0.0.1:5432/aptscore',
});

const { rows: buildings } = await pool.query(`
  SELECT bbl, unit_count_res
  FROM aptscore.building_metrics
  WHERE unit_count_res IS NOT NULL AND unit_count_res > 0
    AND total_violations_3yr > 0
  ORDER BY random()
  LIMIT $1`, [SAMPLE]);

if (buildings.length === 0) {
  console.error('No scoreable buildings found. Run `make etl-refresh` first.');
  process.exit(1);
}

const effectiveYears = SCORING_CONFIG.recencyHalfLifeYears / Math.LN2;
const loads = [];

for (const b of buildings) {
  const { rows: vs } = await pool.query(`
    SELECT violation_class, category, outcome, issued_date
    FROM aptscore.violation_scored
    WHERE bbl = $1 AND issued_date > CURRENT_DATE - INTERVAL '10 years'`, [b.bbl]);

  const total = vs.reduce((sum, v) => sum + violationWeight({
    violationId: 0,
    category: v.category,
    violationClass: v.violation_class,
    outcome: v.outcome,
    issuedDate: v.issued_date.toISOString().slice(0, 10),
    apartment: null,
    description: '',
  }, asOf), 0);

  const units = Math.max(b.unit_count_res, SCORING_CONFIG.minUnitsForNormalization);
  loads.push(total / units / effectiveYears);
}

loads.sort((a, b) => a - b);
const at = (p) => loads[Math.min(loads.length - 1, Math.floor(loads.length * p))];
const median = at(0.5);
// Invert score = 100 * (1+load)^(-1/k) at the median.
const recommended = Math.log(1 + median) / Math.log(100 / TARGET);

const score = (load, k) => Math.round(100 * Math.pow(1 + load, -1 / k));

console.log(`\nsampled ${loads.length} buildings with violations\n`);
console.log('weighted load per unit per year');
for (const p of [0.1, 0.25, 0.5, 0.75, 0.9, 0.99]) {
  console.log(`  p${String(p * 100).padStart(2)}  ${at(p).toFixed(3)}`);
}
console.log(`\ncurrent loadCurveK = ${SCORING_CONFIG.loadCurveK}`);
console.log(`recommended       = ${recommended.toFixed(3)}  (median building scores ${TARGET})\n`);
console.log('resulting score distribution at the recommended scale:');
for (const p of [0.1, 0.25, 0.5, 0.75, 0.9, 0.99]) {
  console.log(`  p${String(p * 100).padStart(2)}  ${String(score(at(p), recommended)).padStart(3)}`);
}
console.log('\n(low percentile = few violations = high score)\n');

await pool.end();
