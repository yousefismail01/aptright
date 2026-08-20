/**
 * Optional cache over Upstash's REST API.
 *
 * REST rather than a Redis TCP client because serverless instances are
 * short-lived: a persistent socket per instance is exactly the connection
 * churn that makes Redis expensive on this runtime, and a plain fetch needs no
 * dependency and no connection at all.
 *
 * Entirely optional. With no credentials configured every call is a no-op and
 * the app serves straight from Postgres -- correct, just warmer. A cache
 * outage must slow this product down, never take it down.
 */
const URL_ = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
const enabled = Boolean(URL_ && TOKEN);

async function command(args: (string | number)[]): Promise<unknown> {
  if (!enabled) return null;
  try {
    const res = await fetch(`${URL_}/${args.map((a) => encodeURIComponent(a)).join('/')}`, {
      headers: { Authorization: `Bearer ${TOKEN}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(2_000),
    });
    if (!res.ok) return null;
    return ((await res.json()) as { result?: unknown }).result ?? null;
  } catch {
    return null; // never let the cache fail a request
  }
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  const raw = await command(['get', key]);
  if (typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function cacheSet(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  await command(['set', key, JSON.stringify(value), 'EX', ttlSeconds]);
}
