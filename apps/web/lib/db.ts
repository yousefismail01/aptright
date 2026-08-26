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

/**
 * TLS is required for anything that is not a loopback connection, regardless of
 * what the connection string says.
 *
 * node-postgres only turns TLS on when the URL carries sslmode, so a URL pasted
 * without it connects in cleartext and reports success either way. Deciding it
 * here means a mis-pasted variable fails to connect instead of quietly shipping
 * credentials and every row across the network in the clear.
 */
function sslConfig(url: string | undefined) {
  if (!url) return undefined;
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return { rejectUnauthorized: true };
  }
  const local = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  if (local) return undefined;
  // rejectUnauthorized is the whole point: without it TLS still encrypts but
  // authenticates nothing, so an interposed certificate goes unnoticed.
  return { rejectUnauthorized: true };
}

/**
 * The connection string with libpq's TLS parameters removed.
 *
 * We decide TLS in sslConfig above -- deliberately, so a URL pasted without
 * sslmode cannot connect in cleartext. That makes the parameters in the URL
 * redundant, and as of pg 8.16 they are also noisy: node-postgres now prints
 * "SECURITY WARNING: The SSL modes 'prefer', 'require', and 'verify-ca' are
 * treated as aliases for 'verify-full'" on every cold start that sees one.
 *
 * The warning is telling us it is being *stricter* than asked, which is what we
 * want and already what we configure. Dropping the parameters keeps one place
 * deciding how this connects, and stops a line that reads like a vulnerability
 * from appearing in the logs of a product about housing records.
 */
function withoutLibpqTlsParams(raw: string | undefined): string | undefined {
  if (!raw) return raw;
  try {
    const u = new URL(raw);
    for (const k of ['sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'channel_binding']) {
      u.searchParams.delete(k);
    }
    return u.toString();
  } catch {
    // Not a URL we can parse. Hand it back untouched rather than mangling a
    // connection string we do not understand.
    return raw;
  }
}

export const pool =
  globalForDb.aptscorePool ??
  new Pool({
    connectionString: withoutLibpqTlsParams(process.env.DATABASE_URL),
    ssl: sslConfig(process.env.DATABASE_URL),
    max: 6,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,

    /**
     * COST GUARDS, NOT PERFORMANCE TUNING.
     *
     * Neon bills compute by the hour the instance is awake, and it stays awake
     * as long as a query is running. A single pathological plan, the kind a
     * stale statistic produces, can therefore hold the meter open for hours
     * while returning nothing useful. This once turned a 45 second refresh into
     * a fifty minute one on this very database.
     *
     * Ten seconds is far beyond anything a report needs: the slowest query here
     * is the violation list, which runs in tens of milliseconds against its
     * index. Anything past that is a bug, and failing fast costs a request
     * where hanging costs money.
     */
    statement_timeout: 10_000,
    /**
     * A transaction left open holds its connection and keeps the compute from
     * suspending. Nothing in this app opens one for more than a moment.
     */
    idle_in_transaction_session_timeout: 15_000,
  });

if (process.env.NODE_ENV !== 'production') globalForDb.aptscorePool = pool;

export function query<T extends QueryResultRow>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return pool.query<T>(sql, params).then((r) => r.rows);
}

/**
 * For the nightly maintenance work, which legitimately runs for minutes.
 *
 * The pool's ten second statement_timeout is sized for serving a report and
 * would kill a percentile rebuild outright. Raising it on a pooled connection
 * would leak the higher limit to whatever request borrows that connection next,
 * so this takes a dedicated client, raises the ceiling for that session only,
 * and hands it back with the default restored even if the query throws.
 *
 * The ceiling is still a ceiling. A refresh that has not finished in five
 * minutes is not going to, and on a metered database an unbounded query is an
 * unbounded bill.
 */
export async function queryLong<T extends QueryResultRow>(
  sql: string,
  params: unknown[] = [],
  timeoutMs = 300_000,
): Promise<T[]> {
  const client = await pool.connect();
  try {
    await client.query(`SET statement_timeout = ${Number(timeoutMs)}`);
    const res = await client.query<T>(sql, params);
    return res.rows;
  } finally {
    try {
      await client.query('SET statement_timeout = DEFAULT');
      client.release();
    } catch {
      // If the reset fails the connection is already unhealthy; releasing it
      // with an error tells the pool to discard rather than reuse it.
      //
      // AND NOTHING ELSE. An earlier version returned [] from this handler,
      // which is a `return` inside a `finally`: it discards whatever the try
      // block was doing, including an exception on its way up. A query that
      // failed on a broken connection -- where the reset then fails for the
      // same reason -- came back to the caller as a successful empty result.
      // The nightly refresh runs through here, so that reads as "rebuilt zero
      // buildings, all good" and the failure never surfaces. Swallow the reset
      // error, never the caller's.
      client.release(true);
    }
  }
}
