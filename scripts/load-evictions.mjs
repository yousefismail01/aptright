#!/usr/bin/env node
/**
 * Marshal-executed residential evictions, citywide.
 *
 * About 133,000 rows since 2017, which is small enough that restricting it to
 * the borough we currently score would save nothing and would have to be undone
 * the moment coverage widens.
 *
 * The dataset carries BBL directly, so unlike the complaints feed there is no
 * borough/block/lot arithmetic to get wrong.
 *
 *   DATABASE_URL=... node scripts/load-evictions.mjs
 */
import pg from 'pg';

const SODA = 'https://data.cityofnewyork.us/resource/6z8x-wfk4.json';
const PAGE = 5_000;

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const pool = new pg.Pool({
  connectionString: url,
  ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: true },
});

const token = process.env.SOCRATA_APP_TOKEN;
const headers = token ? { 'X-App-Token': token } : {};
if (!token) console.warn('  no SOCRATA_APP_TOKEN set; the city will throttle this.');

const rows = [];
for (let offset = 0; ; offset += PAGE) {
  const qs = new URLSearchParams({
    $limit: String(PAGE),
    $offset: String(offset),
    $order: ':id',
    // Residential only. A commercial eviction says nothing about a home, and
    // mixing them would inflate the count for any building with a shopfront.
    $where: "residential_commercial_ind='Residential' AND bbl IS NOT NULL",
  });
  const res = await fetch(`${SODA}?${qs}`, { headers });
  if (!res.ok) throw new Error(`evictions responded ${res.status}`);
  const page = await res.json();
  if (page.length === 0) break;

  for (const e of page) {
    const bbl = String(e.bbl ?? '').trim();
    if (!/^\d{10}$/.test(bbl)) continue;
    const date = (e.executed_date ?? '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    // No stable unique key is published, so build one from the fields that
    // together identify a single execution.
    const id = [e.court_index_number ?? '', e.docket_number ?? '', bbl, date,
      e.eviction_apt_num ?? ''].join('|');
    rows.push([id, bbl, date, e.eviction_apt_num || null, e.borough || null]);
  }
  process.stdout.write(`\r  fetched ${rows.length.toLocaleString()}`);
  if (page.length < PAGE) break;
}
console.log(`\n  ${rows.length.toLocaleString()} residential evictions`);

const client = await pool.connect();
try {
  await client.query('BEGIN');
  await client.query('TRUNCATE aptright.evictions');
  for (let i = 0; i < rows.length; i += 1000) {
    const chunk = rows.slice(i, i + 1000);
    const values = chunk.map((_, j) =>
      `($${j * 5 + 1},$${j * 5 + 2},$${j * 5 + 3},$${j * 5 + 4},$${j * 5 + 5})`).join(',');
    await client.query(
      `INSERT INTO aptright.evictions (id, bbl, executed_date, apartment, borough)
       VALUES ${values} ON CONFLICT (id) DO NOTHING`,
      chunk.flat(),
    );
  }
  await client.query(
    `INSERT INTO aptright.dataset_versions (dataset, source_url, row_count, loaded_at, data_as_of)
     VALUES ('evictions', $1, $2, now(), (SELECT max(executed_date) FROM aptright.evictions))
     ON CONFLICT (dataset) DO UPDATE SET source_url = EXCLUDED.source_url,
       row_count = EXCLUDED.row_count, loaded_at = EXCLUDED.loaded_at,
       data_as_of = EXCLUDED.data_as_of`,
    ['https://data.cityofnewyork.us/City-Government/Evictions/6z8x-wfk4', rows.length],
  );
  await client.query('COMMIT');
} catch (e) {
  await client.query('ROLLBACK');
  throw e;
} finally {
  client.release();
}

console.log('  loaded. refreshing rollups...');
await pool.query('SELECT aptright.refresh_complaints_and_evictions()');
const { rows: [check] } = await pool.query(
  `SELECT count(*) FILTER (WHERE evictions_total > 0) AS buildings,
          sum(evictions_total) AS total
     FROM aptright.building_metrics`);
console.log(`  ${Number(check.buildings).toLocaleString()} buildings carry ${Number(check.total).toLocaleString()} evictions`);
await pool.end();
