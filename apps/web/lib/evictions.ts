import { pool, query } from './db';

/**
 * Marshal-executed residential evictions, refreshed.
 *
 * Small enough to replace whole in one run -- about 133,000 rows since 2017 --
 * which matters because the source publishes no change feed and no updated-at.
 * The same shape as the ownership refresh, and for the same reason: the only
 * way to see a correction or a withdrawal is to take the current file.
 *
 * WHY THIS IS NOT scripts/load-evictions.mjs CALLED FROM A CRON. That script
 * TRUNCATEs before it knows the fetch succeeded, so a network failure halfway
 * through leaves the table empty and every report silently reporting zero
 * evictions for a building that has had several. Staging first and swapping
 * inside one transaction is the whole difference, and it is the reason this
 * lives here rather than being shelled out to.
 */

const SODA = 'https://data.cityofnewyork.us/resource/6z8x-wfk4.json';
const PAGE = 20_000;

/**
 * 112,659 residential rows with a usable BBL as of 2026-08. Well under that is
 * a truncated fetch, not a city that stopped evicting people.
 */
const MIN_ROWS = 60_000;

export class EvictionsRefusedError extends Error {}

type Row = [string, string, string, string | null, string | null];

export interface EvictionsResult { fetched: number; stored: number; newest: string | null }

export async function syncEvictions(budgetMs = 210_000): Promise<EvictionsResult> {
  const deadline = Date.now() + budgetMs;
  const token = process.env.SOCRATA_APP_TOKEN;
  const headers: HeadersInit = token ? { 'X-App-Token': token } : {};

  const rows: Row[] = [];
  const seen = new Set<string>();

  for (let offset = 0; ; offset += PAGE) {
    if (Date.now() > deadline) {
      throw new EvictionsRefusedError(
        `ran out of time after ${rows.length.toLocaleString()} rows`);
    }
    const qs = new URLSearchParams({
      $limit: String(PAGE),
      $offset: String(offset),
      $order: ':id',
      // Residential only. A commercial eviction says nothing about a home, and
      // mixing them would inflate the count for any building with a shopfront.
      $where: "residential_commercial_ind='Residential' AND bbl IS NOT NULL",
    });
    const res = await fetch(`${SODA}?${qs}`, {
      headers, signal: AbortSignal.timeout(90_000),
    });
    if (!res.ok) throw new EvictionsRefusedError(`evictions responded ${res.status}`);
    const page = (await res.json()) as Record<string, unknown>[];

    for (const e of page) {
      const bbl = String(e.bbl ?? '').trim();
      if (!/^\d{10}$/.test(bbl)) continue;
      const date = String(e.executed_date ?? '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      // No stable unique key is published, so build one from the fields that
      // together identify a single execution. Deduplicated here rather than by
      // ON CONFLICT, so the count below is the count that will be stored.
      const apt = (e.eviction_apt_num as string) || null;
      const id = [e.court_index_number ?? '', e.docket_number ?? '', bbl, date, apt ?? ''].join('|');
      if (seen.has(id)) continue;
      seen.add(id);
      rows.push([id, bbl, date, apt, (e.borough as string) || null]);
    }
    if (page.length < PAGE) break;
  }

  if (rows.length < MIN_ROWS) {
    throw new EvictionsRefusedError(
      `only ${rows.length.toLocaleString()} rows, below the ${MIN_ROWS.toLocaleString()} `
      + `floor; refusing to replace the eviction record`);
  }

  const stored = await swap(rows);
  const [{ newest }] = await query<{ newest: string | null }>(
    `SELECT max(executed_date)::text AS newest FROM aptscore.evictions`);

  await query(
    `INSERT INTO aptscore.dataset_versions (dataset, source_url, row_count, loaded_at, data_as_of)
     VALUES ('evictions', $1, $2, now(), $3::date)
     ON CONFLICT (dataset) DO UPDATE SET source_url = EXCLUDED.source_url,
       row_count = EXCLUDED.row_count, loaded_at = EXCLUDED.loaded_at,
       data_as_of = EXCLUDED.data_as_of`,
    [SODA, stored, newest]);

  return { fetched: rows.length, stored, newest };
}

/** Stage the whole file, then replace, on one connection in one transaction. */
async function swap(rows: Row[]): Promise<number> {
  const client = await pool.connect();
  let poisoned = false;
  try {
    await client.query('SET statement_timeout = 240000');
    await client.query('BEGIN');
    await client.query(`
      CREATE TEMP TABLE eviction_stage (
        id text PRIMARY KEY, bbl char(10), executed_date date,
        apartment text, borough text
      ) ON COMMIT DROP`);

    for (let i = 0; i < rows.length; i += 1_000) {
      const chunk = rows.slice(i, i + 1_000);
      const values = chunk.map((_, j) =>
        `($${j * 5 + 1},$${j * 5 + 2},$${j * 5 + 3},$${j * 5 + 4},$${j * 5 + 5})`).join(',');
      await client.query(
        `INSERT INTO eviction_stage (id, bbl, executed_date, apartment, borough)
         VALUES ${values} ON CONFLICT DO NOTHING`,
        chunk.flat());
    }

    // Inside the transaction, so no reader ever sees an empty table: the
    // truncate and the refill commit together or not at all.
    await client.query('TRUNCATE aptscore.evictions');
    const res = await client.query(
      `INSERT INTO aptscore.evictions (id, bbl, executed_date, apartment, borough)
       SELECT id, bbl, executed_date, apartment, borough FROM eviction_stage`);
    await client.query('COMMIT');
    return res.rowCount ?? 0;
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch { /* connection already gone */ }
    poisoned = true;
    throw e;
  } finally {
    if (poisoned) {
      client.release(true);
    } else {
      try {
        await client.query('SET statement_timeout = DEFAULT');
        client.release();
      } catch {
        client.release(true);
      }
    }
  }
}
