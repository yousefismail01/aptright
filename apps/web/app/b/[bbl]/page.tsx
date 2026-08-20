import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { buildingSummary } from '../../../lib/building-summary';
import { BuildingView } from './BuildingView';

export const dynamic = 'force-dynamic';

/**
 * A building's report, addressed by BBL alone.
 *
 * The BBL is the city's own identifier for a tax lot, so it is the natural key
 * for this page. It also keeps the URL short enough to paste into a message,
 * and gives Next a route to generate a preview card from, which a query string
 * cannot do.
 */
export async function generateMetadata(
  { params }: { params: { bbl: string } },
): Promise<Metadata> {
  const s = await buildingSummary(params.bbl).catch(() => null);
  if (!s) return { title: 'Building report | AptRight' };

  const title = `${s.address ?? `BBL ${s.bbl}`} | AptRight`;
  const description =
    s.score === null
      ? 'The city holds no record for this building.'
      : `${s.headline}. ${s.openHazardous} open hazardous violation${s.openHazardous === 1 ? '' : 's'}`
        + (s.medianOpen !== null ? `, against a typical ${Math.round(s.medianOpen)} nearby.` : '.');

  return { title, description, openGraph: { title, description }, twitter: { title, description } };
}

export default async function BuildingPage(
  { params }: { params: { bbl: string } },
) {
  if (!/^\d{10}$/.test(params.bbl)) notFound();
  return <BuildingView bbl={params.bbl} />;
}
