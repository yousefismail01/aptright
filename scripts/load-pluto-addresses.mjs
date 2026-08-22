#!/usr/bin/env node
/**
 * A street address for every tax lot.
 *
 * building_metrics.address is sourced from HPD registrations, which only exist
 * for buildings required to register. Citywide that leaves 71,463 lots with no
 * address at all, and since the report page is server rendered from the BBL
 * alone, those pages introduced themselves as "BBL 4156510010" instead of a
 * street. PLUTO carries an address for every lot in the city; we simply never
 * loaded that column.
 *
 *   SOCRATA_APP_TOKEN=... DATABASE_URL=... node scripts/load-pluto-addresses.mjs
 */
import pg from 'pg';

const SODA = 'https://data.cityofnewyork.us/resource/64uk-42ks.json';
const PAGE = 50_000;

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const pool = new pg.Pool({
  connectionString: url,
  ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: true },
});
const token = process.env.SOCRATA_APP_TOKEN;
if (!token) console.warn('  no SOCRATA_APP_TOKEN set; the city will throttle this.');
const headers = token ? { 'X-App-Token': token } : {};

const rows = [];
for (let offset = 0; ; offset += PAGE) {
  const qs = new URLSearchParams({
    $select: 'bbl,address,zipcode',
    $where: 'address IS NOT NULL',
    $order: 'bbl',
    $limit: String(PAGE),
    $offset: String(offset),
  });
  const res = await fetch(`${SODA}?${qs}`, {
    headers, signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) throw new Error(`PLUTO responded ${res.status}`);
  const page = await res.json();
  if (page.length === 0) break;
  for (const r of page) {
    // PLUTO publishes BBL as a float string ("2054800111.00000000").
    const bbl = String(r.bbl ?? '').split('.')[0].padStart(10, '0');
    const address = String(r.address ?? '').trim();
    if (!/^\d{10}$/.test(bbl) || !address) continue;
    rows.push([bbl, address]);
  }
  console.log(`  ${rows.length.toLocaleString()} addresses`);
  if (page.length < PAGE) break;
}

const client = await pool.connect();
try {
  await client.query('BEGIN');
  await client.query(
    'CREATE TEMP TABLE pluto_addr (bbl text PRIMARY KEY, address text) ON COMMIT DROP');
  for (let i = 0; i < rows.length; i += 2000) {
    const chunk = rows.slice(i, i + 2000);
    const values = chunk.map((_, j) => `($${j * 2 + 1},$${j * 2 + 2})`).join(',');
    await client.query(
      `INSERT INTO pluto_addr (bbl, address) VALUES ${values} ON CONFLICT DO NOTHING`,
      chunk.flat());
  }
  // HPD's address wins where it exists: it names the building the violations
  // were written against. PLUTO fills the silence.
  const r = await client.query(
    `UPDATE aptscore.building_metrics m
        SET address = initcap(lower(p.address))
       FROM pluto_addr p
      WHERE p.bbl = m.bbl AND m.address IS NULL`);

  // And onto the lot itself, which is the only place left to look for a
  // building that has no building_metrics row at all -- the case that sent a
  // reader a page headed "Brooklyn, block 2521 lot 29".
  const l = await client.query(
    `UPDATE aptscore.pluto p
        SET address = initcap(lower(a.address))
       FROM pluto_addr a
      WHERE a.bbl = p.bbl
        AND p.address IS DISTINCT FROM initcap(lower(a.address))`);
  await client.query('COMMIT');
  console.log(`  filled ${r.rowCount.toLocaleString()} missing building addresses`);
  console.log(`  stamped ${l.rowCount.toLocaleString()} lot addresses`);
} catch (e) {
  await client.query('ROLLBACK');
  throw e;
} finally {
  client.release();
}
await pool.end();
