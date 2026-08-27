import type { Metadata } from 'next';
import Link from 'next/link';
import { SearchBox } from '../../components/SearchBox';
import { Section } from '../../components/Section';

export const metadata: Metadata = {
  title: 'How AptRight works | Methodology and sources',
  description:
    'How the building condition score is calculated, which city datasets it uses, '
    + 'and what AptRight deliberately does not claim.',
  // The only indexable page that was missing one. Google is currently showing
  // two hostnames for this site -- apex for some results, www for others -- and
  // a page with no canonical is a page that gives it nothing to consolidate on
  // beyond whichever host it happened to crawl first.
  alternates: { canonical: '/how-it-works' },
};

export default function HowItWorks() {
  return (
    <main className="page py-12 md:py-16">
      <div className="max-w-3xl">
      <p className="eyebrow rise">Methodology</p>
      <h1 className="font-display mt-3 text-4xl leading-tight rise md:text-6xl" style={{ animationDelay: '40ms' }}>
        How a report is built
      </h1>
      <p
        className="mt-5 max-w-measure text-lg leading-relaxed text-ink-soft rise"
        style={{ animationDelay: '80ms' }}
      >
        Every figure comes from a public city record and links back to it. Here is how those
        records turn into a number, and just as importantly, what that number does not mean.
      </p>

      <Section id="address" eyebrow="Step one" title="Finding the right building">
        <p>
          You pick from a list rather than typing freely. Each suggestion carries a{' '}
          <strong className="text-ink">BBL</strong>, the Borough Block Lot number that identifies a
          tax lot, and every record we pull is keyed to it.
        </p>
        <p>
          The worst thing this could do is confidently report on the wrong building. So we never
          guess at an address, and never accept one the city cannot confirm.
        </p>
      </Section>

      <Section id="scoring" eyebrow="Step two" title="Weighing the violations">
        <p>
          HPD issues four classes, and each one carries a deadline the city sets. A is non
          hazardous with 90 days to fix, B is hazardous with 30, C is immediately hazardous with
          21. The fourth, Class I, covers everything from missing paperwork to a vacate order, so
          the letter alone tells you very little. Counting them is not enough.
        </p>
        <p>
          <strong className="text-ink">The deadline is the real test.</strong> Whether a landlord
          corrected something inside the window is the city&rsquo;s judgement, not ours, which
          makes it the most honest number on a report. We show it on every violation and we lead
          with how many ran past it.
        </p>
        <p>
          <strong className="text-ink">Class alone misleads.</strong> Under Local Law 55 every
          pest violation is automatically Class C, the same class as no heat in January. Score by
          class and a single mouse outranks a winter without heating. So we weight each violation by
          what it actually is. Lead and heat sit at the top, paperwork at the bottom.
        </p>
        <p>
          <strong className="text-ink">Age matters, more than we first thought.</strong> Weight
          halves every nine months, and anything still open counts triple, because that is a
          condition you would be moving into.
        </p>
        <p>
          <strong className="text-ink">A violation fixed on time counts nothing.</strong> That is
          not a judgement about the landlord, it is what the records show: we tested the score
          against five years of history, asking whether a building&rsquo;s record predicts a new
          hazardous violation in the year that follows. A violation the owner fixed inside the
          city&rsquo;s deadline turned out to say almost nothing about what happens next. So the
          number is about the building&rsquo;s condition now, not a verdict on its owner.
        </p>
        <p>
          The owner&rsquo;s record has not gone anywhere. The repair rate below, the direction of
          travel, and the portfolio they are named on are all on the report, stated separately —
          and when a building is clean today but the landlord rarely meets a deadline, the verdict
          at the top says so. Two claims stated plainly beat one number quietly making both.
        </p>
        <p>
          We divide the total by the number of apartments, so a 200 unit building is not punished
          for being large.
        </p>
      </Section>

      <Section id="cure" eyebrow="The number we would look at" title="Whether anyone actually fixes things">
        <p>
          A violation means an inspector showed up. The repair rate means somebody actually did
          something about it, the share fixed before the city&rsquo;s deadline. Two buildings with
          forty violations each are very different places to live if one fixes 90% on time and the
          other fixes 9%.
        </p>
        <p>
          Below ten assessable violations we say so, rather than publish a percentage about a
          named business off a handful of records.
        </p>
      </Section>

      <Section id="stabilization" eyebrow="Rent regulation" title="What we can and cannot tell you about stabilization">
        <p>
          No public list says which apartments are stabilized. But the Department of Finance prints
          the count on every building&rsquo;s annual tax bill, and those figures are public, with a
          link to each source document.
        </p>
        <p>
          So where we have it, we report a fact. <em>The 2024 tax bill recorded 41 of 43.</em> We
          also show how that number has moved since 2018, because a falling count is what
          deregulation looks like in the record. Where we have no bill, we infer from the
          building&rsquo;s age and size, and we label it as an inference.
        </p>
        <p>
          <strong className="text-ink">None of this tells you about one apartment.</strong>{' '}
          Buildings hold stabilized and market rate units side by side. Only New York State can
          answer for a specific unit, it does that free, and every report links you straight there.
        </p>
      </Section>

      <Section id="limits" eyebrow="Plainly" title="What this is not">
        <ul className="space-y-3">
          {[
            ['Not a verdict on a landlord.',
             'We publish what the record says, with its date. We do not characterize anyone.'],
            ['A missing building isn’t a good building.',
             'No HPD record reads as “not found”, never as a clean bill of health.'],
            ['Dismissed violations don’t count.',
             'The city withdraws ~29% of what it issues. Not a repair, not a black mark.'],
            ['Walk times are estimates.',
             'Straight line distance plus an allowance for the street grid. Fine for comparing places, not a routing engine.'],
            ['Not legal advice, and records can be wrong.',
             'Check HPD Online before you decide. Every row links straight there.'],
          ].map(([h, s]) => (
            <li key={h} className="rounded-lg border border-rule bg-paper-raised p-4">
              <p className="font-medium text-ink">{h}</p>
              <p className="mt-1 text-sm">{s}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="sources" eyebrow="Provenance" title="Where the data comes from">
        <p>All public, refreshed daily from NYC Open Data.</p>
        <ul className="mt-2 space-y-2.5">
          {[
            ['HPD violations', 'Every housing maintenance violation, its class, and whether it was corrected on time.', 'https://data.cityofnewyork.us/Housing-Development/Housing-Maintenance-Code-Violations/wvxf-dwi5'],
            ['HPD registrations & contacts', 'Who the city has on file as the owner or managing agent.', 'https://data.cityofnewyork.us/Housing-Development/Registration-Contacts/feu5-w2e2'],
            ['PLUTO', 'Apartment counts, year built, floors. The denominator behind every per unit figure.', 'https://data.cityofnewyork.us/City-Government/Primary-Land-Use-Tax-Lot-Output-PLUTO-/64uk-42ks'],
            ['Rent-stabilized unit counts', 'The number of stabilized apartments printed on each building\u2019s annual Department of Finance tax bill, extracted by JustFix with a link to every source document.', 'https://github.com/nycdb/nycdb'],
            ['HPD complaints', 'What tenants reported, as opposed to what an inspector later confirmed. Counted per complaint rather than per problem, since one call often lists several.', 'https://data.cityofnewyork.us/Housing-Development/Housing-Maintenance-Code-Complaints-and-Problems/ygpa-z7cr'],
            ['Residential evictions', 'Evictions actually carried out by a city marshal since 2017. An allegation is not a finding, and an eviction can follow non-payment, a lease dispute, or a case nobody contested.', 'https://data.cityofnewyork.us/City-Government/Evictions/6z8x-wfk4'],
            ['MTA station entrances', 'Every subway entrance, and which trains serve it.', 'https://data.ny.gov/Transportation/MTA-Subway-Entrances-and-Exits/i9wp-a4ja'],
            ['NYC Parks properties', 'Park boundaries, used to measure distance to the nearest edge.', 'https://data.cityofnewyork.us/Recreation/Parks-Properties/enfh-gkve'],
          ].map(([name, what, href]) => (
            <li key={name} className="flex flex-col gap-0.5 border-b border-rule pb-2.5 last:border-b-0">
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-ink underline decoration-rule underline-offset-4 hover:decoration-ink"
              >
                {name} ↗
              </a>
              <span className="text-sm">{what}</span>
            </li>
          ))}
        </ul>
        <p className="text-sm">
          Every report shows when the city last published each dataset, and warns you when one
          goes stale.
        </p>
      </Section>

      <div className="border-t border-rule pt-12">
        <h2 className="font-display text-2xl">Try it on a real address</h2>
        <div className="mt-5">
          <SearchBox />
        </div>
        <p className="mt-6 text-sm text-ink-faint">
          Or head back to <Link href="/" className="underline decoration-rule underline-offset-4 hover:text-ink">the front page</Link>.
        </p>
      </div>
      </div>
    </main>
  );
}
