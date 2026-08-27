import { NextResponse } from 'next/server';

/**
 * Per-IP fixed window, held in the instance's memory.
 *
 * WHY THIS IS STILL WORTH HAVING ON SERVERLESS: it does not span instances, so
 * the effective ceiling is this limit times the number of warm instances. That
 * is not a real access-control boundary -- but it does cap what any single
 * instance will forward to NYC GeoSearch, which is a free government API with
 * no key and no quota of its own, and it costs nothing to run.
 *
 * FOR PRODUCTION, put Vercel's WAF rate limiting in front of these routes. It
 * enforces globally, rejects at the edge before a function is ever invoked
 * (so abuse costs no compute at all), and needs no code or extra service.
 * Treat this as the floor, not the control.
 */
const LIMIT = 60;
const WINDOW_MS = 60_000;
const MAX_TRACKED_IPS = 10_000;

interface Window { count: number; resetAt: number }
const globalForRl = globalThis as unknown as { aptrightRl?: Map<string, Window> };
const windows = (globalForRl.aptrightRl ??= new Map<string, Window>());

/** Returns a 429 response when the caller is over budget, otherwise null. */
export function rateLimit(req: Request): NextResponse | null {
  const key =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    req.headers.get('x-real-ip') ??
    'unknown';
  const now = Date.now();

  if (windows.size > MAX_TRACKED_IPS) {
    for (const [k, w] of windows) if (now >= w.resetAt) windows.delete(k);
  }

  const win = windows.get(key);
  if (!win || now >= win.resetAt) {
    windows.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return null;
  }

  win.count += 1;
  if (win.count > LIMIT) {
    const retryAfter = Math.ceil((win.resetAt - now) / 1000);
    return NextResponse.json(
      {
        ok: false,
        error: { code: 'RATE_LIMITED', message: `Too many requests. Please try again in ${retryAfter}s.` },
      },
      { status: 429, headers: { 'retry-after': String(retryAfter) } },
    );
  }
  return null;
}
