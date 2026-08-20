import type { Metadata } from 'next';
import Link from 'next/link';
import { SearchBox } from '../../components/SearchBox';

export const metadata: Metadata = {
  title: 'How AptRight works — methodology and sources',
  description:
    'How the building condition score is calculated, which city datasets it uses, '
    + 'and what AptRight deliberately does not claim.',
};

function Section({
  id, eyebrow, title, children,
}: { id: string; eyebrow: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-rule py-12">
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="font-display mt-2 text-3xl md:text-4xl">{title}</h2>
      <div className="mt-5 max-w-measure space-y-4 leading-relaxed text-ink-soft">{children}</div>
    </section>
  );
}

export default function HowItWorks() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-12 md:py-16">
      <p className="eyebrow rise">Methodology</p>
      <h1 className="font-display mt-3 text-4xl leading-tight rise md:text-6xl" style={{ animationDelay: '40ms' }}>
        How a report is built
      </h1>
      <p
        className="mt-5 max-w-measure text-lg leading-relaxed text-ink-soft rise"
        style={{ animationDelay: '80ms' }}
      >
        Every figure comes from a public New York City record, and every one of them links back to
        the record it came from. This page explains how those records become a number, and — just
        as importantly — what that number does not mean.
      </p>

      <Section id="address" eyebrow="Step one" title="Finding the right building">
        <p>
          You pick an address from a list rather than typing one freely. Each suggestion comes from
          the city&rsquo;s own address file and carries a <strong className="text-ink">BBL</strong> —
          the Borough-Block-Lot number that identifies a tax lot. Every record we pull is keyed to
          that BBL.
        </p>
        <p>
          This matters more than it sounds. The worst thing a product like this could do is
          confidently report on the wrong building, so we never guess at an address, and we never
          accept one the city cannot confirm.
        </p>
      </Section>

      <Section id="scoring" eyebrow="Step two" title="Weighing the violations">
        <p>
          Housing inspectors issue violations in three classes: A (non-hazardous, 90 days to fix),
          B (hazardous, 30 days) and C (immediately hazardous, 21 days). Counting them is not
          enough, for two reasons.
        </p>
        <p>
          <strong className="text-ink">Class alone is misleading.</strong> Under Local Law 55 every
          pest violation is automatically Class C — the same class as no heat in January. Score by
          class and a single mouse outranks a winter without heating. So each violation is weighted
          by <em>what it is</em> as well as how hazardous it is: lead paint and heat at the top,
          registration paperwork at the bottom.
        </p>
        <p>
          <strong className="text-ink">Age matters.</strong> A violation from 2015 says much less
          than one from this spring, so weight halves every two years. Anything still open counts
          triple — it is a condition you would be moving into.
        </p>
        <p>
          The total is then divided by the number of apartments, because a 200-unit building will
          always accumulate more violations than a six-unit walk-up without being a worse place to
          live.
        </p>
      </Section>

      <Section id="cure" eyebrow="The number we would look at" title="Whether anyone actually fixes things">
        <p>
          A violation means an inspector showed up. The repair rate means somebody did something
          about it — the share of violations corrected before the city&rsquo;s own deadline. Two
          buildings with forty violations each are completely different places to live if one fixes
          90% on time and the other fixes 9%.
        </p>
        <p>
          We only show it when there is enough history to mean something. Below ten assessable
          violations the report says so rather than publishing a percentage about a named business
          from a handful of records.
        </p>
      </Section>

      <Section id="stabilization" eyebrow="Rent regulation" title="What we can and cannot tell you about stabilization">
        <p>
          There is no public list of which individual apartments are rent stabilized. What does
          exist is better than a guess: the Department of Finance prints the number of stabilized
          units on each building&rsquo;s annual tax bill, and those figures are extracted into a
          public dataset with a link to every source document.
        </p>
        <p>
          So where we have it, we report a fact — <em>&ldquo;the 2024 tax bill recorded 41
          stabilized apartments out of 43&rdquo;</em> — and show how that number has moved since
          2018, because a falling count is what deregulation looks like in the record. Where we
          do not, we fall back to the standard inference from the building&rsquo;s age and size,
          and label it as one.
        </p>
        <p>
          <strong className="text-ink">None of this tells you about a specific apartment.</strong>{' '}
          A building can hold stabilized and market-rate units side by side, and a unit&rsquo;s
          status depends on its own rent history. Only New York State can answer that, and it will
          for free — every report links you there.
        </p>
      </Section>

      <Section id="limits" eyebrow="Plainly" title="What this is not">
        <ul className="space-y-3">
          {[
            ['It is not a verdict on a landlord.',
             'We publish what the record says, with the date it says it. We do not characterise anybody.'],
            ['A missing building is not a good building.',
             'If HPD has no record, the report says exactly that. It is never scored as clean.'],
            ['Dismissed violations do not count against a building.',
             'The city withdraws roughly 29% of what it issues. A withdrawal is not a repair, and it is not a mark against the owner either.'],
            ['Walk times are estimates, not directions.',
             'Straight-line distance with an allowance for the street grid. Good enough to compare places; not a routing engine.'],
            ['It is not legal advice, and records can be wrong.',
             'Check HPD Online before making a decision. Every row here links straight to it.'],
          ].map(([h, s]) => (
            <li key={h} className="rounded-sm border border-rule bg-paper-raised p-4">
              <p className="font-medium text-ink">{h}</p>
              <p className="mt-1 text-sm">{s}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="sources" eyebrow="Provenance" title="Where the data comes from">
        <p>Everything is public, and refreshed daily from New York City Open Data.</p>
        <ul className="mt-2 space-y-2.5">
          {[
            ['HPD violations', 'Every housing maintenance violation, its class, and whether it was corrected on time.', 'https://data.cityofnewyork.us/Housing-Development/Housing-Maintenance-Code-Violations/wvxf-dwi5'],
            ['HPD registrations & contacts', 'Who the city has on file as the owner or managing agent.', 'https://data.cityofnewyork.us/Housing-Development/Registration-Contacts/feu5-w2e2'],
            ['PLUTO', 'Apartment counts, year built, floors — the denominator for everything per-unit.', 'https://data.cityofnewyork.us/City-Government/Primary-Land-Use-Tax-Lot-Output-PLUTO-/64uk-42ks'],
            ['Rent-stabilized unit counts', 'The number of stabilized apartments printed on each building\u2019s annual Department of Finance tax bill, extracted by JustFix with a link to every source document.', 'https://github.com/nycdb/nycdb'],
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
          Each report also shows exactly when the city last published each dataset, and warns you
          when something has gone stale.
        </p>
      </Section>

      <div className="border-t border-rule pt-12">
        <h2 className="font-display text-2xl">Try it on a real address</h2>
        <div className="mt-5">
          <SearchBox />
        </div>
        <p className="mt-6 text-sm text-ink-faint">
          Or go back to <Link href="/" className="underline decoration-rule underline-offset-4 hover:text-ink">the front page</Link>.
        </p>
      </div>
    </main>
  );
}
