import { NextResponse } from 'next/server';
import { autocomplete, UpstreamError } from '../../../../lib/geosearch';
import { rateLimit } from '../../../../lib/rate-limit';

export const runtime = 'nodejs';
// Never statically rendered: the query string is the whole request.
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const limited = rateLimit(req);
  if (limited) return limited;

  const q = new URL(req.url).searchParams.get('q') ?? '';
  try {
    const { suggestions, stale } = await autocomplete(q);
    return NextResponse.json({
      suggestions,
      // The client tells the user when results came from our cache rather than
      // from the city's live address service.
      ...(stale ? { stale: true } : {}),
    });
  } catch (e) {
    if (e instanceof UpstreamError) {
      return NextResponse.json(
        { suggestions: [], error: 'Address lookup is temporarily unavailable.' },
        { status: 503 },
      );
    }
    throw e;
  }
}
