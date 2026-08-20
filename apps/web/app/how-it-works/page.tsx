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
        Every figure comes from a public city record and links back to it. Here&rsquo;s how those
        records become a number — and what that number doesn&rsquo;t mean.
      </p>

      <Section id="address" eyebrow="Step one" title="Finding the right building">
        <p>
          You pick from a list rather than typing freely. Each suggestion carries a{' '}
          <strong className="text-ink">BBL</strong> — the Borough-Block-Lot number identifying a tax
          lot — and every record is keyed to it.
        </p>
        <p>
          The worst thing this could do is confidently report on the wrong building. So we never
          guess at an address, and never accept one the city can&rsquo;t confirm.
        </p>
      </Section>

      <Section id="scoring" eyebrow="Step two" title="Weighing the violations">
        <p>
          Violations come in three classes: A (non-hazardous, 90 days to fix), B (hazardous, 30) and
          C (immediately hazardous, 21). Counting them isn&rsquo;t enough.
        </p>
        <p>
          <strong className="text-ink">Class alone misleads.</strong> Under Local Law 55 every pest
          violation is automatically Class C — the same as no heat in January. Score by class and one
          mouse outranks a winter without heating. So each violation is weighted by what it is:
          lead and heat at the top, paperwork at the bottom.
        </p>
        <p>
          <strong className="text-ink">Age matters.</strong> Weight halves every two years, and
          anything still open counts triple — it&rsquo;s a condition you&rsquo;d move into.
        </p>
        <p>
          The total is divided by apartment count, so a 200-unit building isn&rsquo;t punished for
          being large.
        </p>
      </Section>

      <Section id="cure" eyebrow="The number we would look at" title="Whether anyone actually fixes things">
        <p>
          A violation means an inspector showed up. The repair rate means someone did something —
          the share fixed before the city&rsquo;s deadline. Two buildings with forty violations each
          are very different places to live if one fixes 90% on time and the other 9%.
        </p>
        <p>
          Below ten assessable violations we say so rather than publish a percentage about a named
          business from a handful of records.
        </p>
      </Section>

      <Section id="stabilization" eyebrow="Rent regulation" title="What we can and cannot tell you about stabilization">
        <p>
          No public list says which apartments are stabilized. But the Department of Finance prints
          the count on each building&rsquo;s annual tax bill, and those figures are public with a
          link to every source document.
        </p>
        <p>
          So where we have it we report a fact — <em>&ldquo;the 2024 tax bill recorded 41 of
          43&rdquo;</em> — and show how it&rsquo;s moved since 2018, because a falling count is what
          deregulation looks like. Where we don&rsquo;t, we infer from age and size and label it as
          an inference.
        </p>
        <p>
          <strong className="text-ink">None of this tells you about one apartment.</strong>{' '}
          Buildings hold stabilized and market-rate units side by side. Only New York State can
          answer for a specific unit — free, and every report links you there.
        </p>
      </Section>

      <Section id="limits" eyebrow="Plainly" title="What this is not">
        <ul className="space-y-3">
          {[
            ['Not a verdict on a landlord.',
             'We publish what the record says, with its date. We don’t characterise anyone.'],
            ['A missing building isn’t a good building.',
             'No HPD record reads as “not found”, never as clean.'],
            ['Dismissed violations don’t count.',
             'The city withdraws ~29% of what it issues. Not a repair, not a black mark.'],
            ['Walk times are estimates.',
             'Straight-line distance plus a grid allowance. Fine for comparing; not a routing engine.'],
            ['Not legal advice, and records can be wrong.',
             'Check HPD Online before deciding. Every row links straight there.'],
          ].map(([h, s]) => (
            <li key={h} className="rounded-sm border border-rule bg-paper-raised p-4">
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
          Each report shows when the city last published each dataset, and warns when one goes stale.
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
