import { Pool, type QueryResultRow } from 'pg';

/**
 * One pool per warm serverless instance.
 *
 * `max: 1` is deliberate. Each Vercel instance handles a small number of
 * concurrent requests, but many instances can exist at once, so the real risk
 * is exhausting the database's connection slots rather than starving any one
 * instance. Point DATABASE_URL at the provider's *pooled* endpoint (on Neon,
 * the -pooler host) and let the pooler do the multiplexing.
 *
 * Cached on globalThis so hot reloads in dev and reused instances in
 * production do not open a new pool per invocation.
 */
const globalForDb = globalThis as unknown as { aptscorePool?: Pool };

export const pool =
  globalForDb.aptscorePool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 1,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });

if (process.env.NODE_ENV !== 'production') globalForDb.aptscorePool = pool;

export function query<T extends QueryResultRow>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return pool.query<T>(sql, params).then((r) => r.rows);
}
