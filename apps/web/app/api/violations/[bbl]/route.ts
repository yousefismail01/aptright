import { NextResponse } from 'next/server';
import { bblExists, buildReport } from '../../../../lib/report';
import { rateLimit } from '../../../../lib/rate-limit';

export const runtime = 'nodejs';

/**
 * The violation list for one building, fetched when a reader opens the table.
 *
 * A GET WITH THE BBL IN THE PATH, NOT A POST. The first version was a POST and
 * therefore uncacheable, which meant every panel open ran five database queries
 * and returned 300KB, and anyone walking the 136,157 URLs in the sitemap could
 * force that many uncached queries against a database billed by the second.
 * Keyed by path it is cached at the edge instead, so the second reader of a
 * building costs nothing.
 *
 * There is no user data here to leak by caching: it is the city's public record
 * for a tax lot, the same rows the page itself would have shipped.
 *
 * A day matches the sync. The records change once when the cron runs, and the
 * building pages are on the same cadence.
 */
export const revalidate = 86400;

export async function GET(
  req: Request,
  { params }: { params: Promise<{ bbl: string }> },
): Promise<Response> {
  const limited = rateLimit(req);
  if (limited) return limited;

  const { bbl } = await params;
  if (!/^\d{10}$/.test(bbl)) {
    return NextResponse.json(
      { ok: false, error: 'A ten digit BBL is required.' }, { status: 400 });
  }

  // Bounded, because it reaches normalizeApartment and then a string compare
  // against every row.
  const raw = new URL(req.url).searchParams.get('unit');
  const unit = raw ? raw.slice(0, 16) : undefined;

  // Same gate as every other entry point: ten digits is a shape, not an address,
  // and without it this is an amplifier over a ten billion value space.
  if (!(await bblExists(bbl))) {
    return NextResponse.json({ ok: false, error: 'No such tax lot.' }, { status: 404 });
  }

  try {
    const report = await buildReport({ suggestion: { bbl }, ...(unit ? { unit } : {}) });
    return NextResponse.json({ ok: true, violations: report.violations }, {
      // Set here rather than in next.config: a route handler's own headers win,
      // and Next defaults a dynamic handler to no-store. Without this every
      // panel open is five database queries, and the sitemap is a list of
      // 136,157 of them for anyone who wants to walk it.
      headers: {
        'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800',
      },
    });
  } catch (e) {
    console.error(`violations failed for bbl=${bbl}:`, (e as Error).message);
    return NextResponse.json(
      { ok: false, error: 'We could not load the violation list. Please try again.' },
      { status: 500 },
    );
  }
}
