import { NextResponse } from 'next/server';
import { EvictionsRefusedError, syncEvictions } from '../../../../lib/evictions';
import { requireCronSecret } from '../../../../lib/cron-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Weekly. Marshals execute on the order of hundreds of evictions a week
 * citywide, so a daily full replace would spend a whole file transfer to move a
 * three-year count by a fraction of a percent.
 */
export async function GET(req: Request) {
  const denied = requireCronSecret(req, 'cron/evictions');
  if (denied) return denied;

  try {
    const result = await syncEvictions();
    console.log('[cron/evictions]', JSON.stringify(result));
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    if (e instanceof EvictionsRefusedError) {
      console.error('[cron/evictions] REFUSED:', e.message);
      return NextResponse.json({ ok: false, refused: e.message }, { status: 409 });
    }
    const message = (e as Error).message;
    console.error('[cron/evictions] failed:', message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
