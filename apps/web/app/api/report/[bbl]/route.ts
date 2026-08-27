import { NextResponse } from 'next/server';
import type { ReportResponse } from '@aptright/contracts';
import { bblExists, buildReport } from '../../../../lib/report';
import { rateLimit } from '../../../../lib/rate-limit';

export const runtime = 'nodejs';

/**
 * A whole report for one building, for the client-side callers.
 *
 * A GET WITH THE BBL IN THE PATH, NOT A POST. The POST this replaces could not
 * be cached by anything -- not the edge, not the browser -- so every apartment
 * filter and every tile on the compare page ran the full report query batch
 * against a database billed by the second, every time, for data that is the
 * city's public record and identical for every caller. It was the most
 * expensive endpoint here and the only one paying full price on every hit.
 *
 * Keyed by path and by the unit in the query string, it caches at the edge on
 * the same terms as the violation list, which made exactly this change for
 * exactly this reason.
 *
 * There is no user data to leak by caching. The response is what the page at
 * /b/<bbl> would have rendered anyway.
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
    return NextResponse.json<ReportResponse>({
      ok: false,
      error: { code: 'INVALID_SUGGESTION', message: 'A ten digit BBL is required.' },
    }, { status: 400 });
  }

  // Bounded, because it reaches normalizeApartment and then a string compare
  // against every row.
  const raw = new URL(req.url).searchParams.get('unit');
  const unit = raw ? raw.slice(0, 16) : undefined;

  // Ten digits is a shape, not an address. Without this the endpoint is a
  // five-query amplifier over a ten billion value space.
  if (!(await bblExists(bbl))) {
    return NextResponse.json<ReportResponse>({
      ok: false,
      error: {
        code: 'INVALID_SUGGESTION',
        message: 'That is not a New York City tax lot we can find. '
          + 'Please choose an address from the suggestions list.',
      },
    }, { status: 404 });
  }

  try {
    const report = await buildReport({ suggestion: { bbl }, ...(unit ? { unit } : {}) });
    return NextResponse.json<ReportResponse>({ ok: true, report }, {
      // Set here rather than in next.config: a route handler's own headers win,
      // and Next defaults a dynamic handler to no-store.
      headers: {
        'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800',
      },
    });
  } catch (e) {
    // Log the real error; return a generic one. The raw message can carry SQL
    // text, table names and connection details, and this endpoint is public.
    console.error(`report failed for bbl=${bbl}:`, (e as Error).message);
    return NextResponse.json<ReportResponse>({
      ok: false,
      error: { code: 'INTERNAL', message: 'We could not generate this report. Please try again.' },
    }, { status: 500 });
  }
}
