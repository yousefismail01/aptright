import { Pool, type QueryResultRow } from 'pg';

/**
 * One pool per warm serverless instance.
 *
 * SIZED TO THE REQUEST, NOT TO ONE QUERY. A report issues five independent
 * queries at once; with a single connection they queue behind each other and
 * the parallelism in report.ts buys nothing. Six leaves headroom for the two
 * nested lookups inside the landlord and location branches.
 *
 * The reason to stay small at all is that many instances can exist
 * simultaneously, so the risk is exhausting the database's connection slots
 * rather than starving any one instance. Point DATABASE_URL at the provider's
 * *pooled* endpoint (on Neon, the -pooler host) and let the pooler multiplex;
 * it is built for exactly this shape of traffic.
 *
 * Cached on globalThis so hot reloads in dev and reused instances in production
 * do not open a new pool per invocation.
 */
const globalForDb = globalThis as unknown as { aptscorePool?: Pool };

export const pool =
  globalForDb.aptscorePool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 6,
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
