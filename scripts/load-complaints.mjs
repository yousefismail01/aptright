#!/usr/bin/env node
/**
 * HPD complaints, rolled up per building and category.
 *
 * Complaints are what tenants reported. Violations are what an inspector later
 * confirmed. The gap between the two is the point: a building carrying many
 * complaints and few violations is one where either nobody came out, or the
 * condition was patched before the inspection. Counting violations alone hides
 * both, and both matter to someone deciding whether to sign a lease.
 *
 * The source is 16.2 million problem-level rows, so this never downloads them.
 * Socrata does the grouping and we page through the aggregate, which is a few
 * tens of thousands of rows instead.
 *
 * One subtlety: a complaint can carry several problems, so each complaint
 * appears more than once. count(distinct complaint_id) is what makes "47
 * complaints" mean 47 calls rather than 47 line items.
 *
 *   DATABASE_URL=... node scripts/load-complaints.mjs
 */
import pg from 'pg';
import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';

const SODA = 'https://data.cityofnewyork.us/resource/ygpa-z7cr.json';
const PAGE = 5_000;
const TIMEOUT_MS = 120_000;
const YEARS = 3;

const BOROUGH_DIGIT = {
  MANHATTAN: '1', BRONX: '2', BROOKLYN: '3', QUEENS: '4', 'STATEN ISLAND': '5',
};
// Citywide by default now: the query groups by borough rather than filtering
// on it, so covering five costs the same number of requests as covering one.

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const pool = new pg.Pool({
  connectionString: url,
  ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: true },
});

/**
 * Completed windows are written to disk as they finish.
 *
 * This job makes nine paged passes over sixteen million rows and takes tens of
 * minutes. The first citywide run died to a single DNS failure after 341,245
 * groups and threw away every one of them, which is a bad trade for a transient
 * network blip. Each window now lands on disk the moment it completes, so a
 * restart loses one window rather than the afternoon.
 *
 * Deleted once the results are safely in Postgres.
 */
const CHECKPOINT = '/tmp/aptright-complaints-progress.json';

function loadCheckpoint() {
  if (!existsSync(CHECKPOINT)) return {};
  try {
    return JSON.parse(readFileSync(CHECKPOINT, 'utf8'));
  } catch {
    return {}; // a corrupt checkpoint is just a slower run, never a wrong one
  }
}

function saveCheckpoint(state) {
  try {
    writeFileSync(CHECKPOINT, JSON.stringify(state));
  } catch {
    // Losing the ability to resume is not a reason to abandon the run.
  }
}

const checkpoint = loadCheckpoint();
const resumed = Object.keys(checkpoint).length;
if (resumed > 0) console.log(`  resuming: ${resumed} of 9 windows already done\n`);

const token = process.env.SOCRATA_APP_TOKEN;
const headers = token ? { 'X-App-Token': token } : {};
if (!token) {
  console.warn('  no SOCRATA_APP_TOKEN set. This will work, but the city throttles\n'
    + '  unauthenticated callers hard and a citywide load can take hours instead\n'
    + '  of minutes. A token is free: https://data.cityofnewyork.us/profile/edit/developer_settings\n');
}

const since = new Date(Date.now() - YEARS * 365.25 * 86400_000)
  .toISOString().slice(0, 19);

/**
 * Socrata cannot group sixteen million rows inside its own timeout, so every
 * request is narrowed to one borough and one year. The window is the only thing
 * that made this finish; page size and retries only stopped it failing.
 *
 * PAGE STAYS AT 5,000, AND THIS IS WHY -- MEASURED, so nobody has to wonder
 * again. Offset paging over a GROUP BY re-runs the aggregation for every page,
 * so a larger page looks like it should mean fewer aggregations and less work.
 * It does not. Timed against one year window citywide:
 *
 *     $limit=5000    5,000 groups in  37.8s
 *     $limit=50000  50,000 groups in 125.6s
 *
 * Ten times the rows for three times the wait, which is a real gain per row --
 * and it changes nothing that matters, because a single 50,000 row page already
 * burns 125 of the 300 seconds a Vercel function is allowed. This job cannot be
 * a cron at any page size. It is a machine that runs it, a health check that
 * says when it is overdue, and that is the honest shape of it.
 */
async function get(qs, label, attempt = 0) {
  try {
    const res = await fetch(`${SODA}?${qs}`, {
      headers, signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 429 || res.status >= 500) throw new Error(`status ${res.status}`);
    if (!res.ok) throw new Error(`${label} responded ${res.status}: ${await res.text()}`);
    return await res.json();
  } catch (e) {
    if (attempt >= 7) throw e;
    // Socrata rate limits hard, and a laptop's DNS can drop for a minute at a
    // time. Both recover; neither recovers inside the 45 seconds four attempts
    // allowed, which is how the first citywide run died.
    const wait = Math.min(2 ** attempt * 3000, 60_000);
    process.stdout.write(`    retry ${attempt + 1} in ${wait / 1000}s (${String(e.message).slice(0, 60)})\n`);
    await new Promise((r) => setTimeout(r, wait));
    return get(qs, label, attempt + 1);
  }
}

/**
 * One grouped pass over one year window, for every borough at once.
 *
 * Borough belongs in the GROUP BY, not the WHERE. Filtering by it turned this
 * into five separate paged sequences per window, which meant 45 sequences for a
 * citywide load and enough requests for Socrata to start throttling an
 * unauthenticated caller into a backoff spiral. Grouping instead gives 9.
 */
async function tallyWindow(extra, label, from, to, out) {
  for (let offset = 0; ; offset += PAGE) {
    const qs = new URLSearchParams({
      $select: 'block,lot,borough,major_category,count(distinct complaint_id) as n',
      $where: `received_date >= '${from}' AND received_date < '${to}'${extra}`,
      $group: 'block,lot,borough,major_category',
      $limit: String(PAGE),
      $offset: String(offset),
    });
    const page = await get(qs, label);
    if (page.length === 0) break;
    for (const r of page) {
      const block = String(r.block ?? '').trim();
      const lot = String(r.lot ?? '').trim();
      const digit = BOROUGH_DIGIT[String(r.borough ?? '').trim().toUpperCase()];
      if (!digit) continue;
      if (!/^\d+$/.test(block) || !/^\d+$/.test(lot) || block === '0') continue;
      const bbl = digit + block.padStart(5, '0') + lot.padStart(4, '0');
      const cat = (r.major_category ?? 'OTHER').trim() || 'OTHER';
      out.set(`${bbl}|${cat}`, (out.get(`${bbl}|${cat}`) ?? 0) + Number(r.n || 0));
    }
    console.log(`  ${label} ${from.slice(0, 4)}: ${out.size.toLocaleString()} groups`);
    if (page.length < PAGE) break;
  }
  return out;
}

/** Walks the retention window one year at a time, citywide, resumably. */
async function tally(extra, label) {
  const out = new Map();
  const now = new Date();
  for (let y = 0; y < YEARS; y += 1) {
    const to = new Date(now.getTime() - y * 365.25 * 86400_000).toISOString().slice(0, 19);
    const from = new Date(now.getTime() - (y + 1) * 365.25 * 86400_000)
      .toISOString().slice(0, 19);
    const key = `${label}:${from.slice(0, 10)}`;

    if (checkpoint[key]) {
      for (const [k, n] of Object.entries(checkpoint[key])) out.set(k, n);
      console.log(`  ${label} ${from.slice(0, 4)}: restored from checkpoint`);
      continue;
    }

    const before = new Map(out);
    await tallyWindow(extra, label, from, to, out);

    // Only what this window added, so restoring is additive and idempotent.
    const added = {};
    for (const [k, n] of out) if (before.get(k) !== n) added[k] = n;
    checkpoint[key] = added;
    saveCheckpoint(checkpoint);
  }
  return out;
}

const merged = new Map(); // bbl|cat -> { total, emergency, open }
const total = await tally('', 'total');
const emerg = await tally(" AND type in('EMERGENCY','IMMEDIATE EMERGENCY','HAZARDOUS')", 'emergency');
const open = await tally(" AND complaint_status='OPEN'", 'open');
for (const [k, n] of total) {
  merged.set(k, { total: n, emergency: emerg.get(k) ?? 0, open: open.get(k) ?? 0 });
}
console.log(`  ${merged.size.toLocaleString()} building/category rows`);

/**
 * The day the three year window ends.
 *
 * building_complaints is a rollup with no dates in it, so "97 complaints in 3
 * years" could not say which three years -- a figure four years old and one
 * from this morning were indistinguishable in the database and on the page.
 * Every row now carries the day it was counted to. See migration 026.
 */
const WINDOW_END = new Date().toISOString().slice(0, 10);

const rows = [...merged].map(([k, v]) => {
  const [bbl, cat] = k.split('|');
  return [bbl, cat, v.total, v.emergency, v.open, WINDOW_END];
});

const client = await pool.connect();
try {
  await client.query('BEGIN');
  await client.query('TRUNCATE aptright.building_complaints');
  for (let i = 0; i < rows.length; i += 1000) {
    const chunk = rows.slice(i, i + 1000);
    const values = chunk.map((_, j) =>
      `($${j * 6 + 1},$${j * 6 + 2},$${j * 6 + 3},$${j * 6 + 4},$${j * 6 + 5},$${j * 6 + 6})`).join(',');
    await client.query(
      `INSERT INTO aptright.building_complaints
         (bbl, major_category, complaints_3yr, emergency_3yr, open_now, window_end)
       VALUES ${values}
       ON CONFLICT (bbl, major_category) DO UPDATE
         SET complaints_3yr = EXCLUDED.complaints_3yr,
             emergency_3yr  = EXCLUDED.emergency_3yr,
             open_now       = EXCLUDED.open_now,
             window_end     = EXCLUDED.window_end`,
      chunk.flat(),
    );
  }
  await client.query(
    `INSERT INTO aptright.dataset_versions (dataset, source_url, row_count, loaded_at, data_as_of)
     VALUES ('hpd_complaints', $1, $2, now(), $3::date)
     ON CONFLICT (dataset) DO UPDATE SET source_url = EXCLUDED.source_url,
       row_count = EXCLUDED.row_count, loaded_at = EXCLUDED.loaded_at,
       data_as_of = EXCLUDED.data_as_of`,
    ['https://data.cityofnewyork.us/Housing-Development/Housing-Maintenance-Code-Complaints-and-Problems/ygpa-z7cr',
      rows.length, WINDOW_END],
  );
  await client.query('COMMIT');
} catch (e) {
  await client.query('ROLLBACK');
  throw e;
} finally {
  client.release();
}

// The results are in Postgres now, so the resume file has done its job.
try { unlinkSync(CHECKPOINT); } catch { /* never existed, or already gone */ }

console.log('  loaded. refreshing rollups...');
await pool.query('SELECT aptright.refresh_complaints_and_evictions()');
const { rows: [c] } = await pool.query(
  `SELECT count(*) FILTER (WHERE complaints_3yr > 0) AS buildings,
          sum(complaints_3yr) AS total, sum(complaints_open) AS open
     FROM aptright.building_metrics`);
console.log(`  ${Number(c.buildings).toLocaleString()} buildings, ${Number(c.total).toLocaleString()} complaints, ${Number(c.open).toLocaleString()} still open`);
await pool.end();
