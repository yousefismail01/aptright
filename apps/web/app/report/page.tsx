import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SearchBox } from '../../components/SearchBox';

export const metadata: Metadata = {
  title: 'Check an address | AptRight',
  description:
    'Enter a New York City address to pull the housing record the city already keeps on it.',
  // The canonical page for any building is /b/<bbl>. This one is a doorway and
  // a redirect for old links, so it stays out of the index.
  robots: { index: false, follow: true },
};

/**
 * Two jobs.
 *
 * With a `bbl` it is the old query-string report URL, kept alive because links
 * shared before the move to /b/[bbl] are out in the world already, and a report
 * link that dies is worse than an ugly one.
 *
 * Without one it is the destination for "Check an address" in the header. That
 * button used to land here and immediately redirect to the front page, which
 * cost a round trip and dropped the reader at the top of a marketing hero when
 * what they asked for was the search box.
 */
export default async function ReportPage({
  searchParams,
}: {
  searchParams: Promise<{ bbl?: string; unit?: string }>;
}) {
  const { bbl, unit } = await searchParams;

  if (bbl) {
    if (!/^\d{10}$/.test(bbl)) redirect('/');
    redirect(`/b/${bbl}${unit ? `?unit=${encodeURIComponent(unit)}` : ''}`);
  }

  return (
    <main className="page py-12 md:py-20">
      <div className="max-w-2xl">
        <p className="eyebrow">Check an address</p>
        <h1 className="font-display mt-3 text-3xl leading-tight md:text-5xl">
          Which building are you looking at?
        </h1>
        <p className="mt-4 max-w-measure leading-relaxed text-ink-soft">
          Start typing and pick from the list. We only report on addresses the city can confirm,
          so every figure traces back to a record you can check yourself.
        </p>

        <div className="mt-8">
          <SearchBox size="hero" autoFocus />
        </div>
      </div>
    </main>
  );
}
