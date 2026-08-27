import { NextResponse } from 'next/server';
import { query } from '../../../../lib/db';
import { requireCronSecret } from '../../../../lib/cron-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * DOES THE DATA STILL MOVE?
 *
 * Every other guard in this codebase catches something going wrong while it is
 * happening. Nothing catches the sync simply stopping: the endpoint returns a
 * 500 into a log nobody reads, the pages keep serving from a thirty day cache,
 * and the only visible symptom is a date in the hero that has quietly stopped
 * advancing. A reader would go on being told these records are current.
 *
 * So this asks the one question that matters -- when did each dataset last
 * move -- and answers with an HTTP status: 200 healthy, 503 stale.
 *
 * AND IT PUSHES, RATHER THAN WAITING TO BE POLLED. Pointing an uptime monitor
 * at this endpoint would work and would be the wrong shape twice over. Neon
 * suspends the compute when it is idle, so a check every few minutes keeps the
 * database awake around the clock -- about nineteen dollars a month against a
 * bill that is currently one, to ask a question whose answer changes daily. And
 * polling cannot see the failure that matters most: a cron that has stopped
 * running altogether still serves a cheerful 200 from this route when something
 * finally calls it.
 *
 * A heartbeat catches both. Set HEALTHCHECK_URL and this pings it only when
 * every dataset is current. Silence then means either the data went stale or
 * the schedule stopped, and those are the same alarm.
 *
 * THE THRESHOLDS ARE THE PUBLISHING CADENCE PLUS SLACK, not round numbers.
 * HPD restamps violations daily, so two days late is a real fault. Registrations
 * and evictions refresh weekly here, so ten days covers a missed run without
 * crying about it. PLUTO ships a few times a year and is loaded by hand; a year
 * is the point at which it has genuinely been forgotten.
 *
 * A DATASET MISSING FROM THIS TABLE gets the one-year default, which is another
 * way of saying it is barely watched. Three tables sat outside dataset_versions
 * entirely until migration 026 -- complaints, evictions and rent stabilisation,
 * all three behind live report copy -- and a dataset the check cannot see is one
 * whose staleness can only ever be noticed, never detected.
 */
const STALE_AFTER_HOURS: Record<string, number> = {
  hpd_violations: 48,
  hpd_registrations: 240,
  hpd_contacts: 240,
  evictions: 240,
  // Complaints are the slowest to refresh and the only figure on a report with
  // a stated window -- "97 complaints in 3 years". A month is generous for a
  // job that still runs by hand, and short enough that the window it claims is
  // never badly wrong.
  hpd_complaints: 744,
  pluto_latest: 8_760,
  // Registered once a year against a tax statement. Fifteen months, so a normal
  // filing season passing without a load is a fault and a late one is not.
  rent_stabilization: 10_950,
};

/**
 * HOW OLD THE DATA IS, WHICH IS NOT HOW LONG AGO WE FETCHED IT.
 *
 * The check above asks whether the pipeline ran. It cannot ask whether the
 * pipeline brought anything back, and those are different failures: a loader
 * pointed at a file the city stopped updating runs perfectly, on schedule,
 * forever, and reports healthy while the figures on the site age out.
 *
 * A data integrity audit found exactly that. rent_stabilization was loaded
 * eight days ago carrying data as of 2024-12-31 -- 604 days old, against a
 * source DHCR publishes annually, so a whole year's list was missing and every
 * "41 apartments registered stabilized for 2024" line was a year out of date.
 * The freshness check said ok, because the load was recent.
 *
 * These limits are each source's own publishing cadence with room for a late
 * one, not round numbers.
 */
const DATA_STALE_AFTER_DAYS: Record<string, number> = {
  hpd_violations: 7,       // restamped daily
  hpd_registrations: 60,   // published in batches
  hpd_contacts: 60,
  evictions: 30,           // marshals file continuously
  hpd_complaints: 45,      // aggregated by hand, monthly at best
  pluto_latest: 400,       // a few releases a year
  /*
   * 800, not the 550 this was first set to, and the difference is a lesson
   * about where a threshold comes from.
   *
   * 550 was my guess at "annual, plus slack". It fired at 604 days, and the
   * data was not stale: the source carries no newer year. JustFix's doffer
   * extract of DOF Statements of Account is the only public per-BBL series,
   * rentstab_counts_from_doffer_2024.csv stops at a uc2024 column, and the file
   * was last modified 2026-02-10 -- thirteen months after the year it
   * describes. There is nothing to load.
   *
   * So the limit is now set from the publisher's measured cadence rather than
   * from what "annual" sounds like: 2024 counts arriving in Feb 2026 means 2025
   * counts are due around Feb 2027, at which point this data would be roughly
   * 790 days old. 800 fires shortly after that, when the source really has
   * stopped rather than when it is merely slow.
   *
   * Raising a threshold to quiet a true alarm would be dishonest. This one is
   * raised because the alarm was false, and the thing that makes that checkable
   * is the header of the source file, not an opinion about publishing schedules.
   */
  rent_stabilization: 800,
};

/**
 * Tell the outside world we are alive, and never let that fail the check.
 *
 * A heartbeat service being down is not a reason to report the data as stale --
 * that would turn somebody else's outage into a false alarm about our own. The
 * short timeout is because this runs on the way out of a cron and must not hold
 * a function open waiting on a third party.
 */
async function beat(): Promise<void> {
  const target = process.env.HEALTHCHECK_URL;
  if (!target) return;
  try {
    await fetch(target, { method: 'GET', signal: AbortSignal.timeout(8_000) });
  } catch (e) {
    console.warn('[cron/health] heartbeat ping failed:', (e as Error).message);
  }
}

export async function GET(req: Request) {
  const denied = requireCronSecret(req, 'cron/health');
  if (denied) return denied;

  try {
    const rows = await query<{
      dataset: string; hours: string | null; data_age_days: string | null;
    }>(
      `SELECT dataset,
              EXTRACT(EPOCH FROM (now() - loaded_at)) / 3600 AS hours,
              (CURRENT_DATE - data_as_of)                    AS data_age_days
         FROM aptright.dataset_versions`);

    const checks = rows.map((r) => {
      const limit = STALE_AFTER_HOURS[r.dataset] ?? 8_760;
      const dataLimit = DATA_STALE_AFTER_DAYS[r.dataset] ?? 400;
      const hours = r.hours === null ? null : Math.round(Number(r.hours));
      const dataAge = r.data_age_days === null ? null : Number(r.data_age_days);
      // A dataset that has never loaded is stale by definition, not unknown.
      const loadStale = hours === null || hours > limit;
      // A null data_as_of is not held against a dataset that does not publish
      // one; the load check still covers it.
      const dataStale = dataAge !== null && dataAge > dataLimit;
      return {
        dataset: r.dataset,
        hoursSinceLoad: hours,
        limit,
        dataAgeDays: dataAge,
        dataLimitDays: dataLimit,
        stale: loadStale || dataStale,
        reason: loadStale ? 'not loaded recently' : dataStale ? 'data is old' : null,
      };
    });

    const stale = checks.filter((c) => c.stale);
    if (stale.length > 0) {
      console.error('[cron/health] STALE:', JSON.stringify(stale));
      // Deliberately no ping. Silence is the signal.
      return NextResponse.json({ ok: false, stale, checks }, { status: 503 });
    }

    await beat();
    return NextResponse.json({ ok: true, checks });
  } catch (e) {
    // A health check that cannot reach the database is itself the alert.
    console.error('[cron/health] failed:', (e as Error).message);
    return NextResponse.json({ ok: false, error: 'health check failed' }, { status: 503 });
  }
}
