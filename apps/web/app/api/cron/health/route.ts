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
 * move -- and answers with an HTTP status, because that is the thing an uptime
 * check can already see. 200 healthy, 503 stale. Point any monitor at it with
 * the cron secret and the failure becomes something that pages you rather than
 * something you notice in a month.
 *
 * THE THRESHOLDS ARE THE PUBLISHING CADENCE PLUS SLACK, not round numbers.
 * HPD restamps violations daily, so two days late is a real fault. Registrations
 * refresh weekly here, so ten days covers a missed run without crying about it.
 * PLUTO ships a few times a year and is loaded by hand; a year is the point at
 * which it has genuinely been forgotten.
 */
const STALE_AFTER_HOURS: Record<string, number> = {
  hpd_violations: 48,
  hpd_registrations: 240,
  hpd_contacts: 240,
  pluto_latest: 8_760,
};

export async function GET(req: Request) {
  const denied = requireCronSecret(req, 'cron/health');
  if (denied) return denied;

  try {
    const rows = await query<{ dataset: string; hours: string | null }>(
      `SELECT dataset,
              EXTRACT(EPOCH FROM (now() - loaded_at)) / 3600 AS hours
         FROM aptscore.dataset_versions`);

    const checks = rows.map((r) => {
      const limit = STALE_AFTER_HOURS[r.dataset] ?? 8_760;
      const hours = r.hours === null ? null : Math.round(Number(r.hours));
      return {
        dataset: r.dataset,
        hoursSinceLoad: hours,
        limit,
        // A dataset that has never loaded is stale by definition, not unknown.
        stale: hours === null || hours > limit,
      };
    });

    const stale = checks.filter((c) => c.stale);
    if (stale.length > 0) {
      console.error('[cron/health] STALE:', JSON.stringify(stale));
      return NextResponse.json({ ok: false, stale, checks }, { status: 503 });
    }
    return NextResponse.json({ ok: true, checks });
  } catch (e) {
    // A health check that cannot reach the database is itself the alert.
    console.error('[cron/health] failed:', (e as Error).message);
    return NextResponse.json({ ok: false, error: 'health check failed' }, { status: 503 });
  }
}
