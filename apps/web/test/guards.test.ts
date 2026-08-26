import { describe, expect, it } from 'vitest';
import { StorageCeilingError } from '../lib/sync';

/**
 * The cost guards are the code nobody exercises until the day it matters, which
 * is exactly the code that quietly stops working. These pin the two decisions
 * that are easy to undo by accident.
 */
describe('cost guards', () => {
  it('gives the storage ceiling its own error type', () => {
    const e = new StorageCeilingError('full');
    expect(e).toBeInstanceOf(Error);
    // The cron branches on this to return 507 rather than 500, so that an
    // alert can tell "we are full" from "the sync is broken".
    expect(e).toBeInstanceOf(StorageCeilingError);
  });

  it('defaults the ceiling well above the citywide corpus', async () => {
    const src = await import('node:fs').then((fs) =>
      fs.readFileSync(new URL('../lib/sync.ts', import.meta.url), 'utf8'));
    const m = /APTSCORE_MAX_DB_BYTES \?\? ([0-9_]+)/.exec(src);
    expect(m).not.toBeNull();
    const ceiling = Number(m![1].replaceAll('_', ''));
    // All five boroughs measure about 2.5GB. The ceiling has to clear that with
    // room for years of growth, while still being low enough to catch a runaway.
    expect(ceiling).toBeGreaterThan(4e9);
    expect(ceiling).toBeLessThan(20e9);
  });

  it('keeps the serving timeout short and the maintenance timeout long', async () => {
    const src = await import('node:fs').then((fs) =>
      fs.readFileSync(new URL('../lib/db.ts', import.meta.url), 'utf8'));
    const serving = Number(/statement_timeout: ([0-9_]+)/.exec(src)![1].replaceAll('_', ''));
    const maintenance = Number(/timeoutMs = ([0-9_]+)/.exec(src)![1].replaceAll('_', ''));
    // A report query that takes ten seconds is a bug. A percentile rebuild that
    // takes ten seconds is normal. Both need a ceiling; they are not the same one.
    expect(serving).toBeLessThanOrEqual(15_000);
    expect(maintenance).toBeGreaterThan(serving);
    expect(maintenance).toBeLessThanOrEqual(600_000);
  });
});

/**
 * Resource-exhaustion guards. A BBL is ten digits, which is ten billion
 * possible values, and every report is five queries plus a thirty day cache
 * entry. Walking that number space was a cost amplifier until these landed.
 */
describe('amplification guards', () => {
  it('gates the report page on a real lot before rendering', async () => {
    const src = await import('node:fs').then((fs) =>
      fs.readFileSync(new URL('../app/b/[bbl]/page.tsx', import.meta.url), 'utf8'));
    // Order matters: the existence check has to precede buildReport, or the
    // expensive work has already happened by the time we decide to 404.
    const gate = src.indexOf('bblExists');
    const build = src.indexOf('buildReport({');
    expect(gate).toBeGreaterThan(-1);
    expect(build).toBeGreaterThan(-1);
    expect(gate).toBeLessThan(build);
  });

  it('gates the report API the same way', async () => {
    // The report endpoint moved from a POST at /api/report to a cacheable GET
    // at /api/report/[bbl]. The guard has to move with it: without the
    // existence check this is a five-query amplifier over a ten billion value
    // space, and being cacheable does not help the first request for each of
    // ten billion distinct paths.
    const src = await import('node:fs').then((fs) =>
      fs.readFileSync(new URL('../app/api/report/[bbl]/route.ts', import.meta.url), 'utf8'));
    // `await bblExists(` and not `bblExists`, which also matches the import.
    expect(src).toContain('await bblExists(');
    expect(src.indexOf('await bblExists(')).toBeLessThan(src.indexOf('await buildReport('));
  });

  it('refuses sitemap shards past the end before running the paged query', async () => {
    const src = await import('node:fs').then((fs) =>
      fs.readFileSync(new URL('../app/sitemap.ts', import.meta.url), 'utf8'));
    const guard = src.indexOf('shard >= SHARDS');
    // The paged query specifically, not merely the first mention of the table:
    // a count helper now sits above the guard and used to fail this check for
    // no reason.
    const paged = src.indexOf('LIMIT $1 OFFSET $2');
    expect(guard).toBeGreaterThan(-1);
    expect(paged).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(paged);
  });
});

/**
 * The canonical host moved from the apex to www once already, and six files had
 * it hardcoded. The result was a canonical tag pointing at a 308 and 136,161
 * sitemap URLs that all redirected. These pin the single source of truth.
 */
describe('canonical host', () => {
  it('is declared in exactly one place', async () => {
    const { execSync } = await import('node:child_process');
    const hits = execSync(
      "grep -rl 'https://aptright.com\\|https://www.aptright.com' app components lib "
      + "--include='*.ts' --include='*.tsx' || true",
      { cwd: new URL('..', import.meta.url).pathname, encoding: 'utf8' },
    ).trim().split('\n').filter(Boolean);
    // lib/site.ts is the only file allowed to name the host.
    expect(hits).toEqual(['lib/site.ts']);
  });

  it('has no trailing slash, so joined paths never double up', async () => {
    const { SITE_URL, absoluteUrl } = await import('../lib/site');
    expect(SITE_URL.endsWith('/')).toBe(false);
    expect(absoluteUrl('/b/1020780011')).toBe(`${SITE_URL}/b/1020780011`);
    expect(absoluteUrl('b/1020780011')).toBe(`${SITE_URL}/b/1020780011`);
  });
});

/**
 * Google rejected the sitemap index with "Missing XML tag" because it listed a
 * shard that held nothing, and an empty <urlset> is not a valid sitemap: the
 * spec requires at least one <url>. The index must advertise only shards that
 * carry something.
 */
describe('sitemap index', () => {
  it('lists only shards that hold URLs', async () => {
    const { PER_SITEMAP, SHARDS } = await import('../app/sitemap');
    const needed = (count: number) =>
      Math.min(SHARDS, Math.max(1, Math.ceil(count / PER_SITEMAP)));

    expect(needed(136_157)).toBe(4);          // today: the fifth would be empty
    expect(needed(0)).toBe(1);                // a blip still yields a valid index
    expect(needed(PER_SITEMAP)).toBe(1);      // exactly full is still one shard
    expect(needed(PER_SITEMAP + 1)).toBe(2);
    expect(needed(10_000_000)).toBe(SHARDS);  // never advertises past the end
  });

  it('keeps the per-shard cap under the 50,000 limit', async () => {
    const { PER_SITEMAP } = await import('../app/sitemap');
    expect(PER_SITEMAP).toBeLessThan(50_000);
  });
});

/**
 * Now that the sitemap is public, the violation endpoint is a documented list
 * of 136,157 URLs anyone can walk. Uncached it was five database queries and
 * 300KB per call, against a database billed by the second.
 */
describe('the violation endpoint is cacheable and gated', () => {
  it('sets a shared-cache header on success', async () => {
    const src = await import('node:fs').then((fs) =>
      fs.readFileSync(new URL('../app/api/violations/[bbl]/route.ts', import.meta.url), 'utf8'));
    expect(src).toMatch(/Cache-Control['"]?\s*:\s*['"]public/);
    expect(src).toContain('s-maxage=');
  });

  it('validates the shape and the lot before doing any work', async () => {
    const src = await import('node:fs').then((fs) =>
      fs.readFileSync(new URL('../app/api/violations/[bbl]/route.ts', import.meta.url), 'utf8'));
    const shape = src.indexOf('/^\\d{10}$/');
    const exists = src.indexOf('await bblExists(');
    const build = src.indexOf('await buildReport(');
    expect(shape).toBeGreaterThan(-1);
    expect(shape).toBeLessThan(exists);
    expect(exists).toBeLessThan(build);
  });

  it('rate limits before anything else', async () => {
    const src = await import('node:fs').then((fs) =>
      fs.readFileSync(new URL('../app/api/violations/[bbl]/route.ts', import.meta.url), 'utf8'));
    expect(src.indexOf('rateLimit(req)')).toBeLessThan(src.indexOf('await bblExists('));
  });

  it('never lets the report endpoint into a shared cache', async () => {
    const cfg = await import('node:fs').then((fs) =>
      fs.readFileSync(new URL('../next.config.mjs', import.meta.url), 'utf8'));
    // The report body reflects whatever address the caller searched for.
    expect(cfg).toContain("source: '/api/:path*'");
    expect(cfg).toContain('no-store');
  });
});
