import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { OwnershipRefusedError, syncOwnership } from '../../../../lib/ownership';
import { requireCronSecret } from '../../../../lib/cron-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Weekly, not daily. HPD registrations turn over on the order of months, the
 * refresh replaces the whole file rather than a delta, and every run rebuilds
 * every portfolio -- so running it nightly would spend compute reconfirming
 * that nothing changed. Sunday, before the violation sync, so a week's numbers
 * settle against fresh ownership rather than the other way round.
 */
export async function GET(req: Request) {
  const denied = requireCronSecret(req, 'cron/ownership');
  if (denied) return denied;

  try {
    const result = await syncOwnership();
    console.log('[cron/ownership]', JSON.stringify(result));

    // Portfolio pages are not their own route, but every report that names an
    // owner shows the count beside them. Those pages hold a thirty day cache,
    // so without this a landlord's building count could stay wrong for a month
    // after the record moved. Purging the whole corpus is not on the table;
    // the sitemap index is the cheap thing that changes.
    try { revalidatePath('/'); } catch { /* staleness, not correctness */ }

    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    if (e instanceof OwnershipRefusedError) {
      // A refusal is the guard working, not a crash. Its own status so an alert
      // can tell "we declined to publish a partial file" from "something broke".
      console.error('[cron/ownership] REFUSED:', e.message);
      return NextResponse.json({ ok: false, refused: e.message }, { status: 409 });
    }
    const message = (e as Error).message;
    console.error('[cron/ownership] failed:', message, (e as Error).stack);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
