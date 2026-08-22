import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteSchema } from './SiteSchema';
import { freshness } from '../lib/freshness';
import { SearchBox } from '../components/SearchBox';
import { SampleReport } from '../components/SampleReport';
import { HeroBackdrop } from '../components/HeroBackdrop';

export const metadata: Metadata = {
  description:
    'Look up any New York City address and see the housing records the city already keeps. '
    + 'Open violations, whether the landlord fixes things by the city deadline, rent '
    + 'stabilisation on file, and the trains nearby. Free, no sign up.',
  alternates: { canonical: '/' },
};

/**
 * Revalidated daily so the freshness line below stays true. The page is
 * otherwise static; a date that claims yesterday for a week is worse than no
 * date, because it is the one claim on this page a reader cannot check.
 */
export const revalidate = 86400;

export default async function Home() {
  const { label: recordsAsOf } = await freshness();
  return (
    <>
      <SiteSchema />
    <main>
      {/* ---------------------------------------------------------------- */}
      {/* Hero. The search is the product, so it is above everything else   */}
      {/* and there is nothing to scroll past to reach it.                  */}
      {/* ---------------------------------------------------------------- */}
      {/* No overflow-hidden here. It was clipping the address suggestions, which
          are absolutely positioned under the input and have to be allowed to
          hang over the section below -- a dropdown that stops at a section
          boundary is worse than no dropdown, because the options it cuts off
          are the ones a reader is about to click. Both decorative layers are
          inset-0, so they are confined by their own geometry and never needed
          the clip. */}
      <section className="relative border-b border-rule">
        <HeroBackdrop />

        {/* Faint lot-line grid: the city as a tax map. Drawn over the photo,
            because the grid is the house style and the photo is the guest. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage:
              'linear-gradient(var(--rule) 1px, transparent 1px), linear-gradient(90deg, var(--rule) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
            maskImage: 'radial-gradient(ellipse 80% 60% at 50% 0%, #000 20%, transparent 75%)',
          }}
        />

        <div className="page relative pb-16 pt-14 md:pb-24 md:pt-20">
          <p className="eyebrow rise">New York City</p>

          <h1
            className="font-display mt-4 max-w-[16ch] text-[2.75rem] leading-[0.97] rise md:text-[4.5rem]"
            style={{ animationDelay: '40ms' }}
          >
            The landlord knows.
            <br />
            <span className="italic text-signal">Now you do too.</span>
          </h1>

          <p
            className="mt-6 max-w-measure text-lg leading-relaxed text-ink-soft rise"
            style={{ animationDelay: '80ms' }}
          >
            Every apartment in this city has a paper trail. Violations, repairs, whether the
            rent is regulated. All of it public, and almost nobody reads it before signing.
            Type an address and we will.
          </p>

          <div className="mt-9 max-w-2xl rise" style={{ animationDelay: '120ms' }}>
            <SearchBox size="hero" autoFocus />
          </div>

          {recordsAsOf && (
            <p
              className="font-record mt-5 text-xs text-ink-faint rise"
              style={{ animationDelay: '140ms' }}
            >
              Violation records current to {recordsAsOf}
            </p>
          )}

          <p className="mt-4 text-sm text-ink-faint rise" style={{ animationDelay: '160ms' }}>
            Free, no sign up. Try{' '}
            <Link
              href="/b/1020780011"
              className="underline decoration-rule underline-offset-4 hover:text-ink"
            >
              a building with a heavy record
            </Link>.
          </p>
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* Show the product rather than describe it. Three cards explaining   */}
      {/* what a report contains asked people to imagine it; this is one.    */}
      {/* ---------------------------------------------------------------- */}
      <section className="page py-16 md:py-20">
        <div className="grid gap-10 md:grid-cols-[0.85fr_1.15fr] md:items-center">
          <div>
            <h2 className="font-display text-3xl md:text-4xl">This is a report</h2>
            <p className="mt-4 max-w-measure leading-relaxed text-ink-soft">
              Not a score you have to interpret. A verdict, what is in the building&rsquo;s favor,
              what is against it, and the questions worth asking before you sign anything.
            </p>
            <p className="mt-4 max-w-measure leading-relaxed text-ink-soft">
              Underneath sit the violations, the owner&rsquo;s record across every building they
              file for, the rent regulation history and the nearest trains. All of it one click
              away, none of it in your way.
            </p>
          </div>
          <SampleReport />
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* The honesty section. This is a product about public records about */}
      {/* named businesses; saying plainly what we do not claim is part of  */}
      {/* the product, not fine print.                                      */}
      {/* ---------------------------------------------------------------- */}
      <section className="border-y border-rule bg-paper-sunk/50">
        <div className="page py-16 md:py-20">
          <div className="grid gap-10 md:grid-cols-[1fr_1.1fr]">
            <div>
              <h2 className="font-display text-3xl md:text-4xl">
                We report the record.
                <br />
                We don’t rate landlords.
              </h2>
              <p className="mt-5 max-w-measure leading-relaxed text-ink-soft">
                Every number here comes from the city&rsquo;s own files, dated and linked back to
                the source. Where the record is thin, we tell you.
              </p>
              <Link
                href="/how-it-works"
                className="mt-6 inline-block border-b border-ink pb-0.5 font-medium
                           transition-opacity hover:opacity-60"
              >
                How the score is built →
              </Link>
            </div>

            <ul className="space-y-4">
              {[
                ['No records is not a clean record.',
                 'We say so plainly, and refuse to put a number on it.'],
                ['A repair rate from three violations is hidden.',
                 'Too small a sample to publish about a named business.'],
                ['Withdrawn violations don’t count.',
                 'The city throws out 29% of what it issues. That is not a repair, and not a black mark either.'],
                ['Every number links to its source.',
                 'You shouldn’t have to take our word for it.'],
              ].map(([head, sub]) => (
                <li key={head} className="flex gap-3.5 rounded-sm border border-rule bg-paper-raised p-4">
                  <span aria-hidden className="font-record mt-0.5 text-signal">§</span>
                  <div>
                    <p className="font-medium leading-snug">{head}</p>
                    <p className="mt-1 text-sm leading-relaxed text-ink-soft">{sub}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Closing call to action. */}
      <section className="page py-20 text-center">
        <h2 className="font-display text-3xl md:text-4xl">Looking at a place this week?</h2>
        <p className="mx-auto mt-4 max-w-measure text-ink-soft">
          Fifteen seconds now, on a lease you will live with for a year.
        </p>
        <div className="mx-auto mt-8 max-w-xl text-left">
          <SearchBox />
        </div>
      </section>
    </main>
    </>
  );
}
