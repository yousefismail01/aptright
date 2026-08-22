import type { Metadata } from 'next';
import Link from 'next/link';
import { SearchBox } from '../components/SearchBox';

export const metadata: Metadata = {
  title: 'Not found | AptRight',
  description: 'That page is not here. Look up a New York City address instead.',
  robots: { index: false, follow: true },
};

/**
 * Most arrivals here are a mistyped or truncated BBL in a shared link, so the
 * useful thing to offer is the search rather than an apology and a home button.
 */
export default function NotFound() {
  return (
    <main className="page py-16 md:py-24">
      <div className="max-w-3xl">
        <p className="eyebrow">Not on file</p>
        <h1 className="font-display mt-3 text-4xl leading-tight md:text-5xl">
          There is no page at this address
        </h1>
        <p className="mt-5 max-w-measure text-lg leading-relaxed text-ink-soft">
          The link may have been cut short, or the building identifier in it may not be a real
          New York City tax lot. Searching for the address again is the quickest way back.
        </p>

        <div className="mt-8 max-w-xl">
          <SearchBox />
        </div>

        <div className="mt-10 border-t border-rule pt-6">
          <p className="text-sm text-ink-faint">
            Or go to{' '}
            <Link href="/" className="underline decoration-rule underline-offset-4 hover:text-ink">
              the front page
            </Link>
            ,{' '}
            <Link href="/compare" className="underline decoration-rule underline-offset-4 hover:text-ink">
              compare buildings
            </Link>{' '}
            or{' '}
            <Link href="/saved" className="underline decoration-rule underline-offset-4 hover:text-ink">
              your saved buildings
            </Link>.
          </p>
        </div>
      </div>
    </main>
  );
}
