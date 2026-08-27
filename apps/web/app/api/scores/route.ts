import { NextResponse } from 'next/server';
import { SCORING_CONFIG } from '@aptright/scoring';
import { query } from '../../../lib/db';
import { rateLimit } from '../../../lib/rate-limit';

export const runtime = 'nodejs';

/**
 * CURRENT SCORES FOR A HANDFUL OF BUILDINGS, IN ONE REQUEST.
 *
 * The saved list keeps a score in the browser from the moment a building was
 * saved. That was fine while the scoring never changed, and stopped being fine
 * the day it did: someone who saved a building last week saw last week's number
 * beside a report page showing this week's, which is the product disagreeing
 * with itself about a named building.
 *
 * WHY A BATCH AND NOT /api/report/[bbl] PER BUILDING. That endpoint exists and
 * is cached, but a full report is tens of kilobytes and a saved list holds up
 * to forty of them. Asking for a megabyte to render forty two-digit numbers is
 * the wrong trade even when the edge serves it.
 *
 * Cacheable, because it is the same public record for every caller. The BBLs
 * are sorted before the query so two readers with the same saved list in a
 * different order share a cache entry rather than each paying for their own.
 */
export const revalidate = 86400;

/** The saved list is capped at 40; anything past that is not a saved list. */
const MAX_BBLS = 40;

export async function GET(req: Request): Promise<Response> {
  const limited = rateLimit(req);
  if (limited) return limited;

  const raw = new URL(req.url).searchParams.get('bbls') ?? '';
  const bbls = [...new Set(raw.split(',').map((b) => b.trim()))]
    .filter((b) => /^\d{10}$/.test(b))
    .sort()
    .slice(0, MAX_BBLS);

  if (bbls.length === 0) return NextResponse.json({ ok: true, scores: {} });

  try {
    const rows = await query<{ bbl: string; weighted_load: string | null; address: string | null }>(
      `SELECT bbl, weighted_load, address
         FROM aptright.building_metrics
        WHERE bbl = ANY($1::char(10)[])`,
      [bbls],
    );

    const scores: Record<string, { score: number | null; address: string | null }> = {};
    for (const r of rows) {
      const load = r.weighted_load === null ? null : Number(r.weighted_load);
      scores[r.bbl.trim()] = {
        // The same curve the report uses, read from the same constant. A
        // literal here is how the saved list and the report would drift apart
        // again the next time the curve moves.
        score: load === null
          ? null
          : Math.round(100 * (1 + load) ** (-1 / SCORING_CONFIG.loadCurveK)),
        address: r.address,
      };
    }

    return NextResponse.json({ ok: true, scores }, {
      headers: { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' },
    });
  } catch (e) {
    console.error('scores failed:', (e as Error).message);
    // The saved list still renders without us; it just shows what it stored.
    return NextResponse.json({ ok: false, scores: {} }, { status: 500 });
  }
}
