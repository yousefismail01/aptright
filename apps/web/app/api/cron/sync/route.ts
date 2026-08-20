import { NextResponse } from 'next/server';
import { syncViolations } from '../../../../lib/sync';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/**
 * Fluid Compute allows up to 300s on every plan (800s on Pro). The sync stops
 * fetching at 240s of its own accord, leaving room to rebuild metrics and
 * commit the watermark.
 */
export const maxDuration = 300;

export async function GET(req: Request) {
  // Vercel Cron sends this header; a public endpoint that rewrites the
  // database must not be callable by anyone who guesses the path.
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  try {
    const result = await syncViolations();
    console.log('[cron/sync]', JSON.stringify(result));
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    // Fail loudly in logs, quietly to the caller. The watermark is only
    // advanced on success, so the next run retries the same window.
    console.error('[cron/sync] failed:', (e as Error).message);
    return NextResponse.json(
      { ok: false, error: 'sync failed' },
      { status: 500 },
    );
  }
}
