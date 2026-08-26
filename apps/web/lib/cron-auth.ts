import { timingSafeEqual } from 'node:crypto';

/**
 * Constant time, so a cron endpoint cannot be used as an oracle. A plain !==
 * returns as soon as two bytes differ, which leaks the length of the matching
 * prefix to anyone willing to measure. Worth closing even over a network,
 * because these endpoints rewrite the database.
 *
 * Lifted out of the sync route when a second cron appeared: two copies of a
 * comparison this fiddly is one copy too many, and the one that gets a fix
 * later would not be the one that needed it.
 */
export function secretMatches(header: string | null, secret: string): boolean {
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

/**
 * FAIL CLOSED. An earlier version of the sync route skipped the check when
 * CRON_SECRET was unset, which is exactly backwards: a misconfigured deploy --
 * and an empty variable is easy to create by accident -- would silently expose
 * a database-writing endpoint to the internet. Refusing to run is the safe
 * failure; a cron that does not fire is visible in sync_state, whereas an open
 * write endpoint is not visible at all.
 *
 * Returns a Response to send, or null when the caller is authorised.
 */
export function requireCronSecret(req: Request, label: string): Response | null {
  /*
   * PRODUCTION ONLY, whatever the secret says.
   *
   * Every preview deployment gets its own URL and inherits the project's
   * environment variables -- which today means the same DATABASE_URL and the
   * same CRON_SECRET as production. So a branch pushed for review publishes a
   * set of endpoints that will rewrite the live database, at an address that
   * changes with every commit and that nobody is watching.
   *
   * Vercel does not schedule crons on preview deployments, so nothing fires
   * these by itself. The exposure is a URL that exists and works, and the fix
   * is for the handler to know which environment it is in rather than trusting
   * that nobody will call it. Reads on a preview are fine and useful; writes
   * belong to one deployment.
   *
   * VERCEL_ENV is set by the platform and is not user-settable in project
   * settings. Locally it is undefined, which is why the check is for a value
   * that is present and wrong rather than for one that is absent.
   */
  const env = process.env.VERCEL_ENV;
  if (env && env !== 'production') {
    console.warn(`[${label}] refusing to run on ${env}`);
    return new Response('Not available in this environment', { status: 403 });
  }

  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error(`[${label}] CRON_SECRET is not set; refusing to run`);
    return new Response('Not configured', { status: 503 });
  }
  if (!secretMatches(req.headers.get('authorization'), secret)) {
    return new Response('Unauthorized', { status: 401 });
  }
  return null;
}
