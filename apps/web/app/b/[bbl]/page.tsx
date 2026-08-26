import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { buildingSummary } from '../../../lib/building-summary';
import { bblExists, buildReport } from '../../../lib/report';
import { Suspense } from 'react';
import { BuildingSchema } from './BuildingSchema';
import { BuildingView } from './BuildingView';
import { CompactSearch } from '../../../components/CompactSearch';
import { ReportBody } from '../../../components/report/ReportBody';
import { ReportSkeleton } from '../../../components/report/ReportSkeleton';
import { describeBbl } from '../../../lib/format';

/**
 * Cached until something actually changes, not until a timer runs out.
 *
 * A one day expiry looks harmless until you count the pages. Citywide there are
 * 145,864 worth indexing, and roughly 220 of them see a new violation on any
 * given day. Expiring all of them every 24 hours meant regenerating six hundred
 * pages for every one that had changed, each costing five database queries, and
 * a crawler working through the sitemap would have paid that bill in full.
 *
 * So the timer is long and the nightly sync purges the pages it knows moved.
 * Push beats pull when the writer already knows what it wrote. The long expiry
 * stays as a backstop in case a purge is ever missed.
 */
export const revalidate = 2_592_000; // 30 days

/**
 * Empty on purpose. Returning no params tells Next this dynamic route is
 * statically generated rather than rendered per request; `dynamicParams`
 * defaults to true, so a BBL nobody has asked for yet is built on first request
 * and then served from the cache until it revalidates.
 *
 * Building 28,000 pages at deploy time would make every deploy take hours for
 * pages most of which nobody will open. Building them on first hit costs one
 * slow request each, once a day.
 */
export async function generateStaticParams() {
  return [];
}

/**
 * A building's report, addressed by BBL alone.
 *
 * The BBL is the city's own identifier for a tax lot, so it is the natural key
 * for this page. It also keeps the URL short enough to paste into a message,
 * and gives Next a route to generate a preview card from, which a query string
 * cannot do.
 */
export async function generateMetadata(
  { params }: { params: Promise<{ bbl: string }> },
): Promise<Metadata> {
  const { bbl } = await params;
  const s = await buildingSummary(bbl).catch(() => null);
  if (!s) {
    return {
      title: 'Building report | AptRight',
      // Nothing on file means nothing worth indexing. Better to withhold the
      // page from search than to publish an empty one under our own domain.
      robots: { index: false, follow: true },
    };
  }

  const title = `${s.address ?? describeBbl(s.bbl)} | AptRight`;
  const description =
    s.score === null
      ? 'The city holds no record for this building.'
      : `${s.headline}. ${s.openHazardous} open hazardous violation${s.openHazardous === 1 ? '' : 's'}`
        + (s.medianOpen !== null ? `, against a typical ${Math.round(s.medianOpen)} nearby.` : '.');

  return {
    title,
    description,
    alternates: { canonical: `/b/${bbl}` },
    openGraph: { title, description, url: `/b/${bbl}` },
    twitter: { title, description },
  };
}

export default async function BuildingPage(
  { params }: { params: Promise<{ bbl: string }> },
) {
  const { bbl } = await params;
  if (!/^\d{10}$/.test(bbl)) notFound();
  // Ten digits is a shape, not an address. Without this, walking the number
  // space would mint a cached page and five database queries per request.
  if (!(await bblExists(bbl))) notFound();

  // Rendered here rather than fetched in the browser. A failure falls through
  // to the client, which retries and shows its own error: a database blip
  // should degrade the page, not replace it with a 500.
  const full = await buildReport({ suggestion: { bbl } }).catch(() => null);

  // Strip the violation list from what the page ships. Every summary above the
  // table reads `openHazardous` or `metrics`, so the rows are dead weight until
  // a reader opens the panel: they were 97% of the payload and 58GB of cache
  // across 145,864 pages. LazyViolations fetches them on demand.
  const report = full && {
    ...full,
    violations: { ...full.violations, unit: [], building: [] },
  };

  return (
    <>
      {report && <BuildingSchema report={report} />}
      <main className="page py-8 md:py-12">
        <CompactSearch
          label={report?.address.label ?? 'Change address'}
          bbl={bbl}
          fromLot={report?.address.fromLot ?? false}
        />
        <Suspense
          fallback={report ? <ReportBody report={report} /> : <ReportSkeleton />}
        >
          <BuildingView bbl={bbl} initialReport={report} />
        </Suspense>
      </main>
    </>
  );
}
