import Link from 'next/link';
import { SearchBox } from '../components/SearchBox';

export default function Home() {
  return (
    <main>
      {/* ---------------------------------------------------------------- */}
      {/* Hero. The search is the product, so it is above everything else   */}
      {/* and there is nothing to scroll past to reach it.                  */}
      {/* ---------------------------------------------------------------- */}
      <section className="relative overflow-hidden border-b border-rule">
        {/* Faint lot-line grid: the city as a tax map. */}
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

        <div className="relative mx-auto max-w-5xl px-5 pb-16 pt-14 md:pb-24 md:pt-20">
          <p className="eyebrow rise">New York City · Public housing records</p>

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
            Every New York apartment has a paper trail — violations, complaints, how quickly the
            owner actually fixes things. It is all public, and almost nobody reads it before
            signing a lease. Type an address and we will.
          </p>

          <div className="mt-9 max-w-2xl rise" style={{ animationDelay: '120ms' }}>
            <SearchBox size="hero" autoFocus />
          </div>

          <p className="mt-6 text-sm text-ink-faint rise" style={{ animationDelay: '160ms' }}>
            Free, no account. Try{' '}
            <Link
              href="/report?bbl=1020780011&label=543+WEST+146+STREET%2C+New+York%2C+NY%2C+USA&lat=40.826817&lon=-73.948861&bin=1061959"
              className="underline decoration-rule underline-offset-4 hover:text-ink"
            >
              a building with a heavy record
            </Link>{' '}
            to see what a report looks like.
          </p>
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* What you get. Three claims, each tied to a specific record.       */}
      {/* ---------------------------------------------------------------- */}
      <section className="mx-auto max-w-5xl px-5 py-16 md:py-20">
        <h2 className="font-display text-3xl md:text-4xl">What a report tells you</h2>

        <div className="mt-10 grid gap-px overflow-hidden rounded-sm border border-rule bg-rule md:grid-cols-3">
          {[
            {
              n: '01',
              title: 'Whether it is falling apart',
              body:
                'Open violations from HPD, weighted by how serious they are and how recent. '
                + 'Lead paint and no heat count for far more than a scuffed wall.',
              foot: 'HPD Housing Maintenance Code violations',
            },
            {
              n: '02',
              title: 'Whether anyone fixes it',
              body:
                'The share of violations the owner corrected before the city’s deadline. '
                + 'Two buildings with the same violation count can be completely different places to live.',
              foot: 'Correction deadlines, Classes A / B / C',
            },
            {
              n: '03',
              title: 'How you would actually get around',
              body:
                'Which trains are near, how far each station really is, and the parks within '
                + 'walking distance — measured from the door, not the neighbourhood.',
              foot: 'MTA station entrances · NYC Parks',
            },
          ].map((c) => (
            <article key={c.n} className="bg-paper-raised p-7">
              <span className="font-record text-xs text-signal">{c.n}</span>
              <h3 className="font-display mt-3 text-2xl leading-tight">{c.title}</h3>
              <p className="mt-3 text-[0.95rem] leading-relaxed text-ink-soft">{c.body}</p>
              <p className="eyebrow mt-5 border-t border-rule pt-3">{c.foot}</p>
            </article>
          ))}
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* The honesty section. This is a product about public records about */}
      {/* named businesses; saying plainly what we do not claim is part of  */}
      {/* the product, not fine print.                                      */}
      {/* ---------------------------------------------------------------- */}
      <section className="border-y border-rule bg-paper-sunk/50">
        <div className="mx-auto max-w-5xl px-5 py-16 md:py-20">
          <div className="grid gap-10 md:grid-cols-[1fr_1.1fr]">
            <div>
              <h2 className="font-display text-3xl md:text-4xl">
                We report the record.
                <br />
                We don’t rate landlords.
              </h2>
              <p className="mt-5 max-w-measure leading-relaxed text-ink-soft">
                Everything here comes from the city&rsquo;s own files, with the date attached and a
                link to the source. Where the records are thin, the report says so instead of
                guessing.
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
                ['A building we have no records for is never scored well.',
                 'It reads “not found in HPD records”, because that is a different thing from a clean record.'],
                ['A repair rate from three violations is not shown at all.',
                 'Too small a sample to say anything about a named business, so we suppress it.'],
                ['Violations the city withdrew do not count against a building.',
                 'HPD dismisses about 29% of what it issues. A dismissal is not a repair, and it is not a black mark.'],
                ['Every number links to the record it came from.',
                 'If you would not take our word for it, you should not have to.'],
              ].map(([head, sub]) => (
                <li key={head} className="flex gap-3.5 rounded-sm bg-paper-raised p-4 shadow-card">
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
      <section className="mx-auto max-w-5xl px-5 py-20 text-center">
        <h2 className="font-display text-3xl md:text-4xl">Looking at a place this week?</h2>
        <p className="mx-auto mt-4 max-w-measure text-ink-soft">
          It takes about fifteen seconds, and it is the cheapest due diligence available on a
          lease you will sign for a year.
        </p>
        <div className="mx-auto mt-8 max-w-xl text-left">
          <SearchBox />
        </div>
      </section>
    </main>
  );
}
