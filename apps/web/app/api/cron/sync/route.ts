import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { StorageCeilingError, syncViolations } from '../../../../lib/sync';

/**
 * How many pages one run will purge.
 *
 * Bounded because a bulk restamp at HPD can touch hundreds of thousands of
 * buildings at once, and purging all of them would schedule a regeneration
 * storm against a database that bills by the second. Anything beyond the cap
 * keeps its cached page until its own thirty day expiry, which is stale but
 * cheap, and correct again the moment someone loads it.
 */
const MAX_PURGES = 5_000;

/**
 * Constant time, so the endpoint cannot be used as an oracle. A plain !==
 * returns as soon as two bytes differ, which leaks the length of the matching
 * prefix to anyone willing to measure; this endpoint rewrites the database, so
 * it is worth closing even though the window is narrow over a network.
 */
function secretMatches(header: string | null, secret: string): boolean {
  if (!header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  // timingSafeEqual throws on a length mismatch, which would leak length on its
  // own. Compare against a same-length buffer and fold the real result in.
  if (a.length !== b.length) {
    timingSafeEqual(a, a);
    return false;
  }
  return timingSafeEqual(a, b);
}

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
  //
  // FAIL CLOSED. An earlier version skipped the check when CRON_SECRET was
  // unset, which is exactly backwards: a misconfigured deploy -- and an empty
  // variable is easy to create by accident -- would silently expose a
  // database-writing endpoint to the internet. Refusing to run is the safe
  // failure; a cron that does not fire is visible in sync_state, whereas an
  // open write endpoint is not visible at all.
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error('[cron/sync] CRON_SECRET is not set; refusing to run');
    return new NextResponse('Not configured', { status: 503 });
  }
  if (!secretMatches(req.headers.get('authorization'), secret)) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  try {
    const result = await syncViolations();

    // Purge exactly the pages whose records moved. Everything else keeps
    // serving from cache and never touches Postgres.
    const { touchedBbls, ...summary } = result;
    let purged = 0;
    for (const bbl of touchedBbls.slice(0, MAX_PURGES)) {
      try {
        revalidatePath(`/b/${bbl}`);
        purged += 1;
      } catch {
        // A failed purge costs staleness, not correctness, and must never take
        // the sync down with it.
      }
    }

    console.log('[cron/sync]', JSON.stringify({
      ...summary,
      purged,
      purgeSkipped: Math.max(0, touchedBbls.length - MAX_PURGES),
      databaseGb: summary.databaseBytes
        ? +(summary.databaseBytes / 1e9).toFixed(2)
        : null,
    }));
    return NextResponse.json({ ok: true, ...summary, purged });
  } catch (e) {
    if (e instanceof StorageCeilingError) {
      // Not a failure of the sync so much as a refusal by it. Worth its own
      // status so an alert can tell "something broke" from "we are full".
      console.error('[cron/sync] STORAGE CEILING:', e.message);
      return NextResponse.json({ ok: false, error: e.message }, { status: 507 });
    }
    // The real message, not a generic one. Reaching this line requires the
    // cron secret, so the only caller who can read it is already trusted, and
    // "sync failed" with no detail cost two deploys of guesswork.
    const message = (e as Error).message;
    console.error('[cron/sync] failed:', message, (e as Error).stack);
    return NextResponse.json(
      { ok: false, error: message },
      { status: 500 },
    );
  }
}
