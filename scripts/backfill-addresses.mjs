#!/usr/bin/env node
/**
 * Give every building an address.
 *
 * WHY ANY OF THEM LACK ONE. `building_metrics.address` comes from the HPD
 * registration record, and a lot that was never registered has none. PLUTO has
 * no address column in our schema, so those buildings fell through to a label of
 * "BBL 2030410038" — which is what a reader saw in the page title after clicking
 * a perfectly good street address in the search box. The label they picked is
 * discarded on navigation, because the URL carries only the BBL.
 *
 * HPD's violation records carry `housenumber` and `streetname` and we never
 * stored them. This fetches one per affected building and fills the gap.
 *
 *   DATABASE_URL=... SOCRATA_APP_TOKEN=... node scripts/backfill-addresses.mjs
 */
import pg from 'pg';

const SODA = 'https://data.cityofnewyork.us/resource/wvxf-dwi5.json';
const BATCH = 50;

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const pool = new pg.Pool({
  connectionString: url,
  ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: true },
});

const token = process.env.SOCRATA_APP_TOKEN;
if (!token) console.warn('  no SOCRATA_APP_TOKEN set; the city will throttle this.\n');
const headers = token ? { 'X-App-Token': token } : {};

/** Title case, because HPD shouts: "4697 3 AVENUE" reads badly in a heading. */
function tidy(house, street) {
  const raw = `${house ?? ''} ${street ?? ''}`.trim().replace(/\s+/g, ' ');
  if (!raw) return null;
  return raw.replace(/\b[A-Z][A-Z']*\b/g, (w) =>
    w.charAt(0) + w.slice(1).toLowerCase());
}

// One violation per addressless building is enough to name it.
const { rows: targets } = await pool.query(`
  SELECT DISTINCT ON (m.bbl) m.bbl, v.violationid
    FROM aptright.building_metrics m
    JOIN aptright.violation_scored v ON v.bbl = m.bbl
   WHERE m.address IS NULL OR m.address = ''
   ORDER BY m.bbl, v.issued_date DESC NULLS LAST`);

console.log(`  ${targets.length} buildings without an address, and with a violation to ask about`);
if (targets.length === 0) { await pool.end(); process.exit(0); }

const byViolation = new Map(targets.map((t) => [String(t.violationid), t.bbl]));
const found = [];

for (let i = 0; i < targets.length; i += BATCH) {
  const chunk = targets.slice(i, i + BATCH);
  const ids = chunk.map((t) => `'${t.violationid}'`).join(',');
  const qs = new URLSearchParams({
    $select: 'violationid,housenumber,streetname',
    $where: `violationid in (${ids})`,
    $limit: String(BATCH),
  });

  let page = [];
  for (let attempt = 0; ; attempt += 1) {
    try {
      const res = await fetch(`${SODA}?${qs}`, {
        headers, signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) throw new Error(`status ${res.status}`);
      page = await res.json();
      break;
    } catch (e) {
      if (attempt >= 5) throw e;
      await new Promise((r) => setTimeout(r, Math.min(2 ** attempt * 2000, 30_000)));
    }
  }

  for (const r of page) {
    const bbl = byViolation.get(String(r.violationid));
    const address = tidy(r.housenumber, r.streetname);
    if (bbl && address) found.push([bbl, address]);
  }
  process.stdout.write(`\r  resolved ${found.length}/${targets.length}`);
}
process.stdout.write('\n');

let written = 0;
for (let i = 0; i < found.length; i += 500) {
  const chunk = found.slice(i, i + 500);
  const values = chunk.map((_, j) => `($${j * 2 + 1},$${j * 2 + 2})`).join(',');
  const res = await pool.query(
    `UPDATE aptright.building_metrics m
        SET address = v.address
       FROM (VALUES ${values}) AS v(bbl, address)
      WHERE m.bbl = v.bbl AND (m.address IS NULL OR m.address = '')`,
    chunk.flat(),
  );
  written += res.rowCount ?? 0;
}

const { rows: [left] } = await pool.query(
  `SELECT count(*)::int AS n FROM aptright.building_metrics
    WHERE address IS NULL OR address = ''`);
console.log(`  wrote ${written} addresses. ${left.n} still without one `
  + '(no violation on file to ask about).');
await pool.end();
