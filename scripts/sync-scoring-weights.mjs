#!/usr/bin/env node
/**
 * Mirror SCORING_CONFIG into the database.
 *
 * packages/scoring stays the single source of truth and stays pure. But
 * percentile ranking has to weigh every building in the city the same way the
 * scorer weighs one, and that computation belongs in SQL. Copying the numbers
 * by hand would let the two drift, producing a score and a percentile that
 * quietly disagree about the same building.
 *
 * So: this script writes them, and test/scoring-parity.test.ts asserts the
 * database agrees with the TypeScript. Run it whenever SCORING_CONFIG changes,
 * and before a full refresh.
 *
 *   DATABASE_URL=... node scripts/sync-scoring-weights.mjs
 */
import { createRequire } from 'node:module';
import pg from 'pg';

const require = createRequire(import.meta.url);
const { SCORING_CONFIG } = require('../packages/scoring/dist/index.js');

const url = process.env.DATABASE_URL;
const pool = new pg.Pool({
  connectionString: url,
  ssl: /localhost|127\.0\.0\.1/.test(url ?? '') ? false : { rejectUnauthorized: false },
});

const client = await pool.connect();
try {
  await client.query('BEGIN');

  await client.query('TRUNCATE aptright.scoring_category_weight');
  for (const [category, weight] of Object.entries(SCORING_CONFIG.base)) {
    await client.query(
      'INSERT INTO aptright.scoring_category_weight (category, weight) VALUES ($1, $2)',
      [category, weight],
    );
  }

  await client.query('TRUNCATE aptright.scoring_class_mult');
  for (const [cls, mult] of Object.entries(SCORING_CONFIG.classMult)) {
    await client.query(
      'INSERT INTO aptright.scoring_class_mult (violation_class, mult) VALUES ($1, $2)',
      [cls, mult],
    );
  }

  await client.query('TRUNCATE aptright.scoring_status_mult');
  for (const [outcome, mult] of Object.entries(SCORING_CONFIG.statusMult)) {
    await client.query(
      'INSERT INTO aptright.scoring_status_mult (outcome, mult) VALUES ($1, $2)',
      [outcome, mult],
    );
  }

  await client.query('TRUNCATE aptright.scoring_scalar');
  for (const [key, value] of Object.entries({
    recencyHalfLifeYears: SCORING_CONFIG.recencyHalfLifeYears,
    lookbackYears: SCORING_CONFIG.lookbackYears,
    minUnitsForNormalization: SCORING_CONFIG.minUnitsForNormalization,
    loadCurveK: SCORING_CONFIG.loadCurveK,
    cureRateMinN: SCORING_CONFIG.cureRateMinN,
  })) {
    await client.query(
      'INSERT INTO aptright.scoring_scalar (key, value) VALUES ($1, $2)',
      [key, value],
    );
  }

  await client.query('COMMIT');
  console.log(
    `synced ${Object.keys(SCORING_CONFIG.base).length} category weights, ` +
    `${Object.keys(SCORING_CONFIG.classMult).length} class multipliers, ` +
    `${Object.keys(SCORING_CONFIG.statusMult).length} status multipliers`,
  );
} catch (e) {
  await client.query('ROLLBACK');
  throw e;
} finally {
  client.release();
  await pool.end();
}
