#!/usr/bin/env node
/**
 * Push the whole city to the hosted database.
 *
 * WHY THIS IS A COPY AND NOT AN ETL RUN. Every dataset here is already loaded,
 * scored, categorised and rolled up on the local machine. Re-fetching six
 * million violations from Socrata to arrive at bytes we already hold would take
 * hours and could produce a slightly different result. The local database is
 * the source of truth for this migration; the daily sync takes over afterwards.
 *
 * WHY IT TRUNCATES. Deleting rows in Postgres does not return the space: the
 * pages stay assigned to that table and nothing else can use them. On a small
 * tier that is the difference between fitting and not. TRUNCATE releases the
 * file immediately, which is the only way to shrink a relation without the
 * double headroom VACUUM FULL needs.
 *
 * THE RISK, PLAINLY. Each table is empty between its truncate and the end of
 * its reload. Reports degrade during that window and violations, the biggest
 * table, is the longest one. Run it before launch, not after. Every table is
 * exported and counted before anything is destroyed, and the script refuses to
 * continue if an export looks wrong.
 *
 *   SOURCE_URL=postgres://localhost/aptright \
 *   DATABASE_URL=postgres://...neon...      \
 *   node scripts/load-citywide.mjs
 *
 * Add --dry-run to export and verify without touching the target.
 * Add --only=violation_scored to move one table at a time, which is worth doing
 * for violations: it is 1.5GB and the longest upload by far.
 */
import { execFileSync } from 'node:child_process';
import { statSync, unlinkSync, existsSync } from 'node:fs';

const SOURCE = process.env.SOURCE_URL;
const TARGET = process.env.DATABASE_URL;
const DRY = process.argv.includes('--dry-run');
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) ?? '').split('=')[1];
if (!SOURCE) throw new Error('SOURCE_URL is required (your local database)');
if (!TARGET && !DRY) throw new Error('DATABASE_URL is required (the Neon database)');

/** Real BBLs only. Borough 1 through 5; anything else is a junk lot. */
const BOROUGHS = "substring(bbl,1,1) IN ('1','2','3','4','5')";

/**
 * Ordered deliberately. building_metrics carries the foreign-key-ish
 * relationship every report reads first, so it lands before the tables that
 * decorate it, and violations goes last because it is the longest window of
 * degraded service.
 */
const TABLES = [
  {
    name: 'pluto',
    columns: null,                       // whole row
    where: BOROUGHS,
  },
  {
    name: 'rent_stabilization',
    columns: null,
    where: BOROUGHS,
  },
  {
    name: 'evictions',
    columns: null,
    where: BOROUGHS,
  },
  {
    name: 'building_complaints',
    columns: null,
    where: BOROUGHS,
  },
  {
    name: 'building_metrics',
    columns: null,
    where: BOROUGHS,
  },
  {
    name: 'violation_scored',
    // Dismissed rows are counted on building_metrics and not stored: they score
    // zero, are excluded from the repair rate, and read as repairs in a table.
    where: `${BOROUGHS} AND outcome <> 'dismissed'`,
    columns: 'violationid,buildingid,bbl,bin,violation_class,category,'
      + 'category_matched,outcome,status,description,issued_date,deadline,'
      + 'closed_on,apartment,rentimpairing,nta',
  },
];

const SELECTED = ONLY ? TABLES.filter((t) => t.name === ONLY) : TABLES;
if (ONLY && SELECTED.length === 0) {
  throw new Error(`--only=${ONLY} matches nothing. Known: ${TABLES.map((t) => t.name).join(', ')}`);
}

function psql(url, sql, quiet = true) {
  return execFileSync('psql', [url, '-v', 'ON_ERROR_STOP=1', '-t', '-A', '-c', sql],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: quiet ? undefined : 'inherit' }).trim();
}

function human(bytes) {
  return bytes > 1e9 ? `${(bytes / 1e9).toFixed(2)}GB` : `${Math.round(bytes / 1e6)}MB`;
}

// ---------------------------------------------------------------------------
// 1. Export everything first. Nothing is destroyed until every file exists and
//    every count looks sane, so a failure here costs time and not data.
// ---------------------------------------------------------------------------
console.log('exporting from local\n');
let totalBytes = 0;
for (const t of SELECTED) {
  const cols = t.columns ?? '*';
  const file = `/tmp/aptright-${t.name}.csv`;
  const rows = Number(psql(SOURCE,
    `SELECT count(*) FROM aptscore.${t.name} WHERE ${t.where}`));
  if (rows === 0) throw new Error(`${t.name} exported zero rows; refusing to continue`);

  psql(SOURCE, `\\copy (SELECT ${cols} FROM aptscore.${t.name} WHERE ${t.where}) `
    + `TO '${file}' WITH (FORMAT csv)`);
  const bytes = statSync(file).size;
  totalBytes += bytes;
  t.file = file;
  t.rows = rows;
  console.log(`  ${t.name.padEnd(22)} ${rows.toLocaleString().padStart(11)} rows  ${human(bytes).padStart(7)}`);
}
console.log(`\n  ${human(totalBytes)} to upload\n`);

if (DRY) {
  console.log('dry run: nothing was written to the target.');
  for (const t of SELECTED) if (existsSync(t.file)) unlinkSync(t.file);
  process.exit(0);
}

// ---------------------------------------------------------------------------
// 2. Replace one table at a time. Each truncate commits on its own so the space
//    is released before the reload needs it; wrapping the pair in a transaction
//    would hold both copies at once, which is the situation we are escaping.
// ---------------------------------------------------------------------------
console.log('replacing tables on the target (reports degrade until this finishes)\n');
for (const t of SELECTED) {
  const before = Number(psql(TARGET, `SELECT count(*) FROM aptscore.${t.name}`));
  process.stdout.write(`  ${t.name.padEnd(22)} ${before.toLocaleString()} -> `);

  psql(TARGET, `TRUNCATE aptscore.${t.name}`);
  const cols = t.columns ? ` (${t.columns})` : '';
  psql(TARGET, `\\copy aptscore.${t.name}${cols} FROM '${t.file}' WITH (FORMAT csv)`);

  const after = Number(psql(TARGET, `SELECT count(*) FROM aptscore.${t.name}`));
  console.log(`${after.toLocaleString()}${after === t.rows ? '' : `  MISMATCH, expected ${t.rows}`}`);

  // Statistics go badly stale after a bulk load, and a stale plan on the
  // violations table once turned a 45 second refresh into fifty minutes.
  psql(TARGET, `ANALYZE aptscore.${t.name}`);
  unlinkSync(t.file);
}

// ---------------------------------------------------------------------------
// 3. Derived tables are rebuilt rather than copied: a percentile is a
//    building's rank among its neighbours, and those neighbours just changed
//    from twenty eight thousand to two hundred and eighteen thousand.
// ---------------------------------------------------------------------------
console.log('\nrebuilding derived data');
for (const fn of [
  'refresh_weighted_load()',
  'refresh_percentiles()',
  'refresh_portfolios()',
  'refresh_benchmarks()',
  'refresh_complaints_and_evictions()',
]) {
  process.stdout.write(`  ${fn.padEnd(38)}`);
  try {
    psql(TARGET, `SELECT aptscore.${fn}`);
    console.log('ok');
  } catch (e) {
    console.log(`FAILED: ${String(e.message).split('\n')[0]}`);
  }
}

const size = psql(TARGET, 'SELECT pg_size_pretty(pg_database_size(current_database()))');
const buildings = psql(TARGET, 'SELECT count(*) FROM aptscore.building_metrics');
const scored = psql(TARGET,
  'SELECT count(*) FROM aptscore.building_metrics WHERE weighted_load IS NOT NULL');
console.log(`\ndone. ${Number(buildings).toLocaleString()} buildings, `
  + `${Number(scored).toLocaleString()} scored. database is ${size}`);
console.log('\nnext: set APTSCORE_BOROUGH_ID to empty in Vercel so the daily sync '
  + 'covers all five boroughs, then redeploy.');
