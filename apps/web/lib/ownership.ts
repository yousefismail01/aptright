import { pool, query, queryLong } from './db';

/**
 * WHO THE CITY SAYS OWNS THE BUILDING, kept current.
 *
 * The daily cron syncs violations and nothing else. Registrations and contacts
 * were loaded by hand at launch, which meant the one part of a report naming a
 * *person* -- "NIMA NABAVI, named on 2 buildings" -- was sourced from a file
 * that had no way of ever changing. A landlord who sold a building last month
 * still owned it here, and a newly registered one did not exist. Of everything
 * on a report that could go quietly stale, this is the one with a name attached
 * to it, so this is the one that gets its own schedule.
 *
 * WHY IT IS A FULL REBUILD AND NOT A DELTA. HPD's registration file is a
 * statement of who is registered *now*; there is no change feed and no
 * updated-at to page through. A registration that lapses does not appear as a
 * row saying so, it simply stops appearing. The only way to notice that is to
 * take the whole current file and replace what we hold, which is also the only
 * way a building correctly loses an owner name when nobody re-registers it.
 *
 * WHICH MEANS THE FAILURE MODE IS DATA LOSS, and the guard below is the whole
 * reason this is safe: everything is staged in a temp table and counted before
 * a single row of building_metrics is touched. A truncated fetch -- a timeout,
 * a bad gateway, Socrata rate-limiting us halfway through -- produces a small
 * staging table, fails the floor, and changes nothing. Better a week-old owner
 * than a hundred thousand buildings that suddenly have no owner at all.
 */

const SODA = 'https://data.cityofnewyork.us/resource';
const REGISTRATIONS = `${SODA}/tesw-yqqr.json`;
const CONTACTS = `${SODA}/feu5-w2e2.json`;
const PAGE = 50_000;

/**
 * How long after a registration expires we still treat it as naming the owner.
 * See the note in syncOwnership for why a year, and what the numbers were at
 * each end of that argument.
 */
const GRACE_DAYS = 365;

/**
 * Below this the file is not plausibly the whole city and we refuse to publish
 * it. HPD lists 165,984 registrations within the grace window as of 2026-08, of
 * 203,887 rows in total. The floor sits well under the live figure so a genuine
 * seasonal dip does not block a refresh, and well over anything a truncated
 * fetch would produce.
 */
const MIN_REGISTRATIONS = 90_000;

/** Same idea for the contact side: 132,287 head officers today. */
const MIN_OFFICERS = 70_000;

export class OwnershipRefusedError extends Error {}

interface Row { bbl: string; name: string }

function headers(): HeadersInit {
  const token = process.env.SOCRATA_APP_TOKEN;
  return token ? { 'X-App-Token': token } : {};
}

async function fetchAll<T>(
  url: string, params: Record<string, string>, deadline: number,
): Promise<T[]> {
  const out: T[] = [];
  for (let offset = 0; ; offset += PAGE) {
    if (Date.now() > deadline) {
      throw new OwnershipRefusedError(
        `ran out of time after ${out.length.toLocaleString()} rows from ${url}`);
    }
    const qs = new URLSearchParams({
      ...params, $limit: String(PAGE), $offset: String(offset),
    });
    const res = await fetch(`${url}?${qs}`, {
      headers: headers(), signal: AbortSignal.timeout(90_000),
    });
    if (!res.ok) throw new OwnershipRefusedError(`${url} responded ${res.status}`);
    const page = (await res.json()) as T[];
    out.push(...page);
    if (page.length < PAGE) return out;
  }
}

/** Borough digit, five digit block, four digit lot. The city's own key. */
function toBbl(boroid: unknown, block: unknown, lot: unknown): string | null {
  const b = String(boroid ?? '').trim();
  const bl = String(block ?? '').trim();
  const lt = String(lot ?? '').trim();
  if (!/^[1-5]$/.test(b) || !/^\d{1,5}$/.test(bl) || !/^\d{1,4}$/.test(lt)) return null;
  return b + bl.padStart(5, '0') + lt.padStart(4, '0');
}

export interface OwnershipResult {
  registrations: number;
  officers: number;
  buildingsNamed: number;
  portfolios: number;
}

export async function syncOwnership(budgetMs = 210_000): Promise<OwnershipResult> {
  const deadline = Date.now() + budgetMs;

  /*
   * Current registrations, plus a year's grace.
   *
   * THE STRICT READING COST TOO MUCH. Filtering to unexpired only took the
   * corpus from 110,735 named buildings to 92,254 -- eighteen thousand reports
   * losing an owner overnight. HPD registrations run on an annual cycle and
   * lapse routinely between renewals; a registration that expired in March
   * names, in almost every case, the person still responsible in August.
   *
   * THE PERMISSIVE READING COSTS MORE. Take the most recent registration at any
   * age and the tail is a decade long: 154,250 unexpired, 165,984 within a
   * year, 195,614 if you accept 2015. Naming a person from a registration the
   * city stopped treating as current eleven years ago is a claim about them
   * that the record does not support.
   *
   * A year is where those two meet. It covers the renewal cycle and the
   * paperwork lag around it, and stops well short of asserting that whoever
   * filed in 2015 is the landlord now.
   */
  //
  // The date is interpolated rather than asked for: this Socrata deployment has
  // no getdate(), and the query fails with a 400 that the floor below would
  // otherwise report as "not enough registrations". A floating timestamp with
  // no zone, because that is how HPD stores these -- appending a Z compares a
  // local date against a UTC instant and drops a day's worth at the boundary.
  const cutoff = new Date(Date.now() - GRACE_DAYS * 86_400_000).toISOString().slice(0, 10);
  const regs = await fetchAll<Record<string, unknown>>(REGISTRATIONS, {
    $select: 'registrationid,boroid,block,lot,lastregistrationdate,registrationenddate',
    $where: `registrationenddate > '${cutoff}T00:00:00'`,
    $order: 'registrationid',
  }, deadline);

  if (regs.length < MIN_REGISTRATIONS) {
    throw new OwnershipRefusedError(
      `only ${regs.length.toLocaleString()} current registrations, below the `
      + `${MIN_REGISTRATIONS.toLocaleString()} floor; refusing to overwrite ownership`);
  }

  const officers = await fetchAll<Record<string, unknown>>(CONTACTS, {
    $select: 'registrationid,firstname,lastname,corporationname',
    $where: "type = 'HeadOfficer'",
    $order: 'registrationcontactid',
  }, deadline);

  if (officers.length < MIN_OFFICERS) {
    throw new OwnershipRefusedError(
      `only ${officers.length.toLocaleString()} head officers, below the `
      + `${MIN_OFFICERS.toLocaleString()} floor; refusing to overwrite ownership`);
  }

  // A person if HPD recorded one, otherwise the corporation on the form. Names
  // keep the city's own casing and spelling: this is a quotation from a public
  // record, and tidying it would make it harder to check against HPD Online.
  const nameFor = new Map<string, string>();
  for (const c of officers) {
    const first = String(c.firstname ?? '').trim();
    const last = String(c.lastname ?? '').trim();
    const corp = String(c.corporationname ?? '').trim();
    const name = [first, last].filter(Boolean).join(' ') || corp;
    const id = String(c.registrationid ?? '').trim();
    if (name && id && !nameFor.has(id)) nameFor.set(id, name.slice(0, 120));
  }

  // One BBL can carry several registrations over the years. The newest wins.
  const newest = new Map<string, { date: string; name: string }>();
  for (const r of regs) {
    const bbl = toBbl(r.boroid, r.block, r.lot);
    if (!bbl) continue;
    const name = nameFor.get(String(r.registrationid ?? '').trim());
    if (!name) continue;
    const date = String(r.lastregistrationdate ?? '');
    const held = newest.get(bbl);
    if (!held || date > held.date) newest.set(bbl, { date, name });
  }

  const rows: Row[] = [...newest].map(([bbl, v]) => ({ bbl, name: v.name }));

  const buildingsNamed = await stage(rows);
  const [{ n }] = await queryLong<{ n: string }>(
    `SELECT aptright.refresh_portfolios()::text AS n`);

  await query(
    `UPDATE aptright.dataset_versions SET loaded_at = now(), row_count = $2
      WHERE dataset = $1`, ['hpd_registrations', regs.length]);
  await query(
    `UPDATE aptright.dataset_versions SET loaded_at = now(), row_count = $2
      WHERE dataset = $1`, ['hpd_contacts', officers.length]);

  return {
    registrations: regs.length,
    officers: officers.length,
    buildingsNamed,
    portfolios: Number(n),
  };
}

/**
 * Stage, then swap, on ONE connection inside ONE transaction.
 *
 * This has to hold a single client for its whole life. A temp table belongs to
 * the session that made it, and queryLong takes a fresh client from the pool
 * per call -- so the staging table would be created on one connection and the
 * inserts would arrive on another, which is a runtime error rather than a
 * subtle bug, but only once real data reaches it.
 *
 * Nothing in building_metrics moves until the whole file is staged and has
 * passed its floor. See the note at the top of this file for why that ordering
 * is the entire safety property here.
 */
async function stage(rows: Row[]): Promise<number> {
  const client = await pool.connect();
  let poisoned = false;
  try {
    // The rebuild is minutes of work; the pool's ten second ceiling is sized
    // for serving a report. Raised for this session only, and the connection
    // is discarded rather than returned if anything goes wrong with it.
    await client.query('SET statement_timeout = 240000');
    await client.query('BEGIN');
    await client.query(
      `CREATE TEMP TABLE owner_stage (bbl char(10) PRIMARY KEY, name text) ON COMMIT DROP`);

    // 2,000 pairs is 4,000 bind parameters, comfortably under Postgres's
    // 65,535 limit with room for the statement itself.
    for (let i = 0; i < rows.length; i += 2_000) {
      const chunk = rows.slice(i, i + 2_000);
      const values = chunk.map((_, j) => `($${j * 2 + 1},$${j * 2 + 2})`).join(',');
      await client.query(
        `INSERT INTO owner_stage (bbl, name) VALUES ${values} ON CONFLICT DO NOTHING`,
        chunk.flatMap((r) => [r.bbl, r.name]));
    }

    const { rows: counted } = await client.query<{ n: string }>(`
      WITH cleared AS (
        -- A building whose registration has lapsed loses its owner name. That
        -- is the point of a full rebuild: silence is what the record now says.
        UPDATE aptright.building_metrics bm SET head_officer_name = NULL
         WHERE bm.head_officer_name IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM owner_stage s WHERE s.bbl = bm.bbl)
        RETURNING 1
      ), named AS (
        UPDATE aptright.building_metrics bm SET head_officer_name = s.name
          FROM owner_stage s
         WHERE s.bbl = bm.bbl AND bm.head_officer_name IS DISTINCT FROM s.name
        RETURNING 1
      )
      SELECT ((SELECT count(*) FROM cleared) + (SELECT count(*) FROM named))::text AS n`);

    await client.query('COMMIT');
    return Number(counted[0]?.n ?? 0);
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch { /* connection is already gone */ }
    // Marked, not released: releasing here and again in the finally would hand
    // the same client back to the pool twice, and the second borrower would be
    // sharing a connection with whoever took it first.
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
