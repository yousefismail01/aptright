import { NextResponse } from 'next/server';
import { ReportRequest, type ReportResponse } from '@aptscore/contracts';
import { buildReport } from '../../../lib/report';
import { rateLimit } from '../../../lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request): Promise<Response> {
  const limited = rateLimit(req);
  if (limited) return limited;

  const body: unknown = await req.json().catch(() => null);

  // Free-text addresses are rejected here, not just discouraged in the UI:
  // the payload must be a suggestion the user picked, carrying a real BBL.
  const parsed = ReportRequest.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json<ReportResponse>({
      ok: false,
      error: {
        code: 'INVALID_SUGGESTION',
        message: 'Please choose an address from the suggestions list.',
      },
    });
  }

  try {
    return NextResponse.json<ReportResponse>({
      ok: true,
      report: await buildReport(parsed.data),
    });
  } catch (e) {
    // Log the real error; return a generic one. The raw message can carry SQL
    // text, table names, and connection details, and this endpoint is public.
    console.error(
      `report failed for bbl=${parsed.data.suggestion.bbl}:`,
      (e as Error).message,
    );
    return NextResponse.json<ReportResponse>({
      ok: false,
      error: { code: 'INTERNAL', message: 'We could not generate this report. Please try again.' },
    });
  }
}
