import { query, queryLong } from './db';

/**
 * Incremental sync of HPD violations from NYC Open Data.
 *
 * WHY INCREMENTAL: the bootstrap path downloads a 4.9GB CSV and rebuilds all
 * 11,175,406 rows -- about two hours of transfer and fifteen minutes of
 * refresh. Measured against the live API, roughly 1% of rows change per day
 * (156,267 over seven days). Re-pulling 11.2M rows nightly to discover that
 * ~20k changed is the most wasteful thing this system could do, and it is also
 * far too slow to run inside a serverless function.
 *
 * Instead we page Socrata by `:updated_at`, upsert only what changed, and
 * recompute metrics only for the buildings those rows touch.
 */

const SODA = 'https://data.cityofnewyork.us/resource/wvxf-dwi5.json';
const DATASET = 'hpd_violations';

/**
 * Restricts the sync to one borough when the deployment only carries one.
 *
 * A partial deployment must not sync the whole city: it would pull in rows for
 * boroughs whose PLUTO data is absent (so the buildings become unscoreable) and
 * would grow the database straight past the free tier it was sized for. Unset
 * means the whole city, which is what a full deployment wants.
 *   1 Manhattan  2 Bronx  3 Brooklyn  4 Queens  5 Staten Island
 */
/**
 * Which borough to sync, by the city's own boroid. Unset means all five.
 *
 * Daily churn citywide runs around 20,000 rows, comfortably inside one run's
 * budget. The exception is a bulk rewrite: HPD occasionally restamps millions
 * of rows at once, and this dataset has had 6,012,808 share a single
 * :updated_at. The compound cursor makes that safe to resume rather than skip,
 * but on a once-a-day cron it takes days to work through. Raise the cron
 * frequency before widening coverage if that matters.
 */
const BOROUGH = process.env.APTSCORE_BOROUGH_ID;

/**
 * Rows per page.
 *
 * Socrata will serve 50,000, and that is what this used to request -- which
 * worked fine on a 24GB laptop and died with "out of memory" on a 2GB Vercel
 * function. A page is held three times over at peak: the raw JSON text, the
 * parsed objects, and the JSON.stringify copy handed to Postgres. 5,000 keeps
 * that footprint in the low tens of megabytes. The extra round trips cost far
 * less than the memory headroom they buy: a normal daily delta is ~4 pages.
 */
const PAGE_SIZE = 5_000;

/**
 * Stop fetching with time to spare so the run can still commit its watermark
 * and rebuild metrics. Exceeding the function limit mid-run would roll back
 * everything and the next run would redo identical work.
 */
/**
 * How long to spend FETCHING, not how long the run may take.
 *
 * The refreshes that follow are not free, and citywide they are much less free
 * than they were: refresh_weighted_load scores six million violations and takes
 * about 90 seconds at 0.25 CU, with percentiles and portfolios adding another
 * 12. A 240 second fetch budget plus two minutes of rebuilding overran the 300
 * second function ceiling the first night we covered all five boroughs, and the
 * sync failed outright rather than doing less.
 *
 * 120 seconds of fetching leaves comfortable room for the rebuild inside the
 * ceiling. Fetching less per run costs nothing in correctness: the watermark
 * only advances on success, so whatever is left is simply the next run's work.
 */
const DEFAULT_BUDGET_MS = 120_000;

/** Where a first-ever sync starts if no watermark exists. */
const COLD_START_LOOKBACK_DAYS = 7;

/**
 * Build one page request.
 *
 * TWO THINGS HERE ARE LOAD-BEARING, both learned the hard way.
 *
 * 1. `$select=:*,*`. Socrata omits system fields by default, so without the
 *    `:*` the rows arrive with no `:updated_at`, the cursor never advances, and
 *    the sync re-fetches the same window forever while reporting success.
 *
 * 2. The cursor is the PAIR (:updated_at, :id), not the timestamp alone. This
 *    dataset is rewritten in bulk, so one timestamp can cover millions of rows
 *    -- 6,012,808 at a single value. Paging on the timestamp alone means any
 *    page boundary landing inside such a block skips every remaining row that
 *    shares it. :id is unique and orderable, so the pair is a total order and
 *    no group can be split.
 */
export function buildSyncUrl(
  watermark: string,
  pageSize: number,
  boroughId = BOROUGH,
  watermarkId: string | null = null,
): string {
  const ts = watermark.replace(/Z$/, '');
  // These three go into a SoQL $where clause as literals, and two of them
  // originate upstream: the watermark pair is read back from whatever Socrata
  // last returned. Nothing here is user input, but a filter clause assembled by
  // string concatenation should still refuse anything that is not the shape it
  // expects, rather than trusting that the upstream never changes.
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(ts)) {
    throw new Error(`refusing to sync: watermark is not an ISO timestamp (${ts})`);
  }
  // Socrata row ids look like `row-93bp-fcpm~ai3f`: alphanumerics plus dash,
  // underscore, dot and TILDE. The first version of this guard omitted the
  // tilde and took the whole citywide sync down the night it first appeared in
  // a watermark. None of these characters can escape a SoQL string literal,
  // which is what the guard is actually for; quotes and backslashes still fail.
  if (watermarkId !== null && !/^[\w.~-]{1,64}$/.test(watermarkId)) {
    throw new Error('refusing to sync: watermark id is not an opaque token');
  }
  if (boroughId && !/^\d{1,2}$/.test(String(boroughId))) {
    throw new Error('refusing to sync: borough id is not numeric');
  }
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50_000) {
    throw new Error('refusing to sync: page size out of range');
  }
  const cursor = watermarkId
    ? `(:updated_at > '${ts}' OR (:updated_at = '${ts}' AND :id > '${watermarkId}'))`
    : `:updated_at > '${ts}'`;
  const where = cursor + (boroughId ? ` AND boroid = '${boroughId}'` : '');
  return (
    `${SODA}?$limit=${pageSize}` +
    `&$order=${encodeURIComponent(':updated_at,:id')}` +
    `&$select=${encodeURIComponent(':*,*')}` +
    `&$where=${encodeURIComponent(where)}`
  );
}

export interface SyncResult {
  rowsSynced: number;
  buildingsRebuilt: number;
  /** Dismissed rows folded into a per-building count and removed. */
  dismissedAbsorbed: number;
  /** Database size after the run, so growth shows up in the daily log. */
  databaseBytes: number | null;
  /**
   * The buildings whose records actually moved. The cron purges exactly these
   * pages rather than letting all of them expire on a timer.
   */
  touchedBbls: string[];
  pages: number;
  watermark: string;
  /** True when the time budget ran out first; the next run resumes here. */
  incomplete: boolean;
  elapsedMs: number;
}

/**
 * Refuse to grow the database past this. Set APTSCORE_MAX_DB_BYTES to change it.
 *
 * The sync is the only thing in this system that adds data unattended, so it is
 * the only place a storage guard belongs. Citywide the corpus grows by about
 * 5,500 newly issued violations a week, roughly 18MB a month, so a healthy
 * database drifts upward slowly and predictably. A sudden jump means something
 * is wrong: a bulk restamp being re-inserted, retention silently not running, or
 * a loop.
 *
 * Stopping short is recoverable. The watermark only advances on success, so the
 * next run resumes exactly where this one gave up once someone has looked.
 * Filling a metered database is not recoverable in the same way: on the free
 * tier it wedges writes entirely, and on a paid one it just bills you.
 */
const MAX_DB_BYTES = Number(process.env.APTSCORE_MAX_DB_BYTES ?? 8_000_000_000);

export class StorageCeilingError extends Error {}

/** Current size, or null when it cannot be read. Never blocks on uncertainty. */
async function databaseBytes(): Promise<number | null> {
  try {
    const [row] = await query<{ bytes: string }>(
      'SELECT pg_database_size(current_database())::text AS bytes');
    const n = Number(row?.bytes);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

export async function syncViolations(budgetMs = DEFAULT_BUDGET_MS): Promise<SyncResult> {
  // Checked before any write, not after. A guard that runs at the end has
  // already let the thing it guards against happen.
  const sizeBefore = await databaseBytes();
  if (sizeBefore !== null && sizeBefore > MAX_DB_BYTES) {
    throw new StorageCeilingError(
      `database is ${(sizeBefore / 1e9).toFixed(2)}GB, over the `
      + `${(MAX_DB_BYTES / 1e9).toFixed(2)}GB ceiling. Sync stopped without writing. `
      + 'Raise APTSCORE_MAX_DB_BYTES deliberately, or find what grew.',
    );
  }
  const startedAt = Date.now();

  const [state] = await query<{ watermark: Date; watermark_id: string | null }>(
    `SELECT watermark, watermark_id FROM aptright.sync_state WHERE dataset = $1`,
    [DATASET],
  );
  let watermark =
    state?.watermark.toISOString() ??
    new Date(Date.now() - COLD_START_LOOKBACK_DAYS * 86_400_000).toISOString();
  let watermarkId: string | null = state?.watermark_id ?? null;

  const touched = new Set<string>();
  let rowsSynced = 0;
  let pages = 0;
  let incomplete = false;

  for (;;) {
    if (Date.now() - startedAt > budgetMs) {
      incomplete = true;
      break;
    }

    // Ordering by :updated_at is what makes the watermark meaningful: each page
    // is strictly newer than the last, so stopping anywhere is safe to resume.
    const url = buildSyncUrl(watermark, PAGE_SIZE, BOROUGH, watermarkId);

    const res = await fetch(url, {
      headers: {
        accept: 'application/json',
        // Raises the anonymous rate limit when present; works fine without one.
        ...(process.env.SOCRATA_APP_TOKEN
          ? { 'X-App-Token': process.env.SOCRATA_APP_TOKEN }
          : {}),
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`Socrata responded ${res.status}`);

    const rows = (await res.json()) as Array<Record<string, unknown>>;
    if (rows.length === 0) break;

    // Five thousand rows through a plpgsql upsert is routinely slower than the
    // ten second ceiling the serving pool carries, and that ceiling silently
    // broke this the first time it shipped. Ingest is maintenance work, not a
    // page render, so it belongs on the maintenance path with its own limit.
    const bbls = await queryLong<{ affected_bbl: string }>(
      `SELECT affected_bbl FROM aptright.upsert_violations($1::jsonb)`,
      [JSON.stringify(rows)],
      120_000,
    );
    for (const b of bbls) touched.add(b.affected_bbl);

    rowsSynced += rows.length;
    pages += 1;

    // Advance past the newest row we actually stored. Taken from the data, not
    // from our clock -- a local clock would skip rows whenever the city
    // publishes late or the job runs early.
    const last = rows[rows.length - 1] as
      { ':updated_at'?: string; ':id'?: string } | undefined;
    const cursor = last?.[':updated_at'];
    const cursorId = last?.[':id'];
    if (!cursor || !cursorId) {
      // Should be unreachable given $select above. Failing loudly beats looping
      // on the same page or, worse, reporting a successful no-op sync.
      throw new Error('Socrata returned rows without :updated_at/:id; cannot advance cursor');
    }
    watermark = cursor;
    watermarkId = cursorId;

    if (rows.length < PAGE_SIZE) break; // caught up
  }

  // Recompute only the buildings whose violations moved. A full rebuild is
  // ~15 minutes; a few hundred buildings is a couple of seconds.
  let buildingsRebuilt = 0;
  let dismissedAbsorbed = 0;
  if (touched.size > 0) {
    // Before anything is recomputed. The city withdraws about a third of what
    // it issues, and those rows score zero and are excluded from the repair
    // rate, so we keep the count and drop the record. Without this the sync
    // puts half a million rows we deliberately ignore back every morning.
    const [d] = await queryLong<{ absorb_dismissed: string }>(
      `SELECT aptright.absorb_dismissed($1::text[])`,
      [Array.from(touched)],
    );
    dismissedAbsorbed = Number(d?.absorb_dismissed ?? 0);

    const [r] = await queryLong<{ refresh_building_metrics: string }>(
      `SELECT aptright.refresh_building_metrics($1::text[])`,
      [Array.from(touched)],
    );
    buildingsRebuilt = Number(r?.refresh_building_metrics ?? 0);

    // refresh_building_metrics deletes and reinserts, and its INSERT predates
    // lat, lon and unit_count_effective, so those come back NULL every time it
    // runs. That silently cost 11,370 buildings their coordinates and their
    // per-apartment denominator before a map made it visible. See migration 024.
    await queryLong(
      `SELECT aptright.refresh_derived_columns($1::text[])`,
      [Array.from(touched)],
    );

    // Weighted load is per-building and can be scoped to what changed.
    await queryLong(`SELECT aptright.refresh_weighted_load()`);

    // Percentiles and portfolios cannot be. A percentile is a building's
    // position among all its neighbours, so one building's violations closing
    // shifts everyone else's rank; a portfolio aggregates across buildings that
    // did not change. Both are recomputed whole -- measured at 0.4s and 0.9s,
    // which is nothing against the sync's 240s budget, and a stale ranking
    // would quietly contradict the score printed beside it.
    await queryLong(`SELECT aptright.refresh_percentiles()`);
    await queryLong(`SELECT aptright.refresh_portfolios()`);
  }

  await query(
    `INSERT INTO aptright.sync_state
       (dataset, watermark, watermark_id, last_run_at, rows_synced, incomplete)
     VALUES ($1, $2, $3, now(), $4, $5)
     ON CONFLICT (dataset) DO UPDATE
       SET watermark = EXCLUDED.watermark,
           watermark_id = EXCLUDED.watermark_id,
           last_run_at = EXCLUDED.last_run_at,
           rows_synced = EXCLUDED.rows_synced,
           incomplete = EXCLUDED.incomplete`,
    [DATASET, watermark, watermarkId, rowsSynced, incomplete],
  );

  // Keep the report's freshness badge honest about what the city published.
  await query(
    `UPDATE aptright.dataset_versions
        SET loaded_at = now(),
            data_as_of = GREATEST(data_as_of, $1::date)
      WHERE dataset = $2`,
    [watermark.slice(0, 10), DATASET],
  );

  // Row counts describe what THIS database holds. They were previously carried
  // in from whichever machine ran the bootstrap, so a subset deployment claimed
  // the full city's totals -- 858,602 PLUTO records while holding 42,544.
  // Reconciling here means the sources panel self-corrects every day.
  await query(`SELECT aptright.reconcile_dataset_versions()`);

  return {
    rowsSynced,
    dismissedAbsorbed,
    databaseBytes: await databaseBytes(),
    touchedBbls: Array.from(touched),
    buildingsRebuilt,
    pages,
    watermark,
    incomplete,
    elapsedMs: Date.now() - startedAt,
  };
}
