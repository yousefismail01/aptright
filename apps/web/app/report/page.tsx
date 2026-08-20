import { redirect } from 'next/navigation';

/**
 * The old query-string report URL, kept alive.
 *
 * Links shared before the move to /b/[bbl] are out in the world already, and a
 * report link that dies is worse than an ugly one.
 */
export default function LegacyReportPage({
  searchParams,
}: {
  searchParams: { bbl?: string; unit?: string };
}) {
  const { bbl, unit } = searchParams;
  if (!bbl || !/^\d{10}$/.test(bbl)) redirect('/');
  redirect(`/b/${bbl}${unit ? `?unit=${encodeURIComponent(unit)}` : ''}`);
}
