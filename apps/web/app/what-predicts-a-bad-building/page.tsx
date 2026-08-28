import type { Metadata } from 'next';
import Link from 'next/link';
import { Section, DocumentHead } from '../../components/Section';
import { SearchBox } from '../../components/SearchBox';

/**
 * THE ONE PAGE HERE THAT IS NOT A RECORD.
 *
 * Every other page reports what the city holds. This one reports something we
 * measured ourselves, and it exists for a reason found by looking at where the
 * traffic actually is: nobody searches an address before they have one, so the
 * 145,000 building pages are the long tail and not the front door. The queries
 * renters do type — how to check a landlord, what the red flags are — are owned
 * by guides written from opinion.
 *
 * Which is the opening. Every figure below comes from running the model against
 * five years of history the same way you would test a forecast, and no guide
 * assembled from advice can say what it found. It is also the honest version of
 * SEO: the page ranks, if it ranks, because it contains something true that is
 * not published anywhere else.
 *
 * The numbers are from scripts/backtest-score.mjs and scripts/tune-score.mjs.
 * If either is re-run and moves, this page is wrong until it is edited.
 */

const UPDATED = '27 August 2026';

export const metadata: Metadata = {
  title: 'What Actually Predicts a Bad NYC Building — We Tested It',
  description:
    'We asked whether a building’s violation record predicts its next hazardous violation, '
    + 'across five years of New York City housing data. A violation fixed on time predicts '
    + 'almost nothing. What is unresolved right now predicts almost everything.',
  alternates: { canonical: '/what-predicts-a-bad-building' },
  openGraph: {
    title: 'What Actually Predicts a Bad NYC Building',
    description:
      'Five out-of-time tests against 6 million housing violations. What the record predicts, '
      + 'what it does not, and what that means before you sign a lease.',
    url: '/what-predicts-a-bad-building',
  },
};

export default function WhatPredicts() {
  return (
    <main className="page py-12 md:py-16">
      <div className="max-w-3xl">
        <DocumentHead
          eyebrow="What we measured"
          title="What actually predicts a bad building"
          standfirst="Most advice about checking a New York apartment is reasonable and untested. We
            had six million violations and five years of history, so we tested ours: does a
            building's record predict what happens to it next? Some of it does. Some of it does
            not, and the part that does not is the part everybody looks at."
          updated={UPDATED}
        />

        <Section id="question" eyebrow="The question" title="Does the record predict anything?">
          <p>
            A building&rsquo;s violation history is easy to read and hard to weigh. Forty
            violations sounds bad. Forty violations across two hundred apartments, all fixed
            inside the city&rsquo;s deadline, is a building that works.
          </p>
          <p>
            So we asked the only question that can be checked: for a building as it stood on
            1 January, using only what was knowable that morning, did it receive a new Class B
            or C violation &mdash; the hazardous ones &mdash; in the following twelve months?
            Five separate years, each tested against a model that had never seen it.
          </p>
          <p>
            The answer is yes, clearly. Across those five years the record ranks a building that
            went on to be cited above one that did not about <strong className="text-ink">80% of
            the time</strong>. That is a real signal, not a coin flip, and it is why the number
            on a report is worth reading at all.
          </p>
        </Section>

        <Section id="fixed" eyebrow="The surprise" title="A violation fixed on time predicts almost nothing">
          <p>
            Our first model counted a corrected violation as evidence against the building, on
            the reasoning that a landlord who collects violations will keep collecting them.
            That reasoning is wrong, and the data says so plainly.
          </p>
          <p>
            When we stopped counting violations the landlord had fixed inside the city&rsquo;s
            deadline, and shortened how long old evidence carries weight from two years to nine
            months, the model went from <strong className="text-ink">0.73 to 0.80</strong> on
            buildings that already had a record &mdash; the hard cases, where every building has
            some history and the question is which ones are actually worse.
          </p>
          <p>
            Read plainly: a repair the landlord completed on schedule tells you very little about
            what happens next. It happened, it was dealt with, and the building moved on. What
            predicts the next hazardous violation is <strong className="text-ink">what is
            unresolved right now</strong>.
          </p>
          <p>
            This has a practical edge for anyone reading a violation list themselves. A long
            history with nothing open is a very different building from a short history with six
            open Class C violations, and the raw count on any city lookup will show you the first
            one as worse.
          </p>
        </Section>

        <Section id="class" eyebrow="The trap" title="Hazard class alone will mislead you">
          <p>
            Under Local Law 55, <strong className="text-ink">every pest violation in New York is
            automatically Class C</strong> &mdash; the same &ldquo;immediately hazardous&rdquo;
            class as no heat in January. A single mouse sighting and a winter without heating
            carry the identical label.
          </p>
          <p>
            Pest citations are common enough that sorting a building&rsquo;s record by class puts
            them on top and buries everything else. Any tool that scores by hazard class alone
            inherits that distortion, and so does anyone eyeballing a list of Class C violations
            and counting them.
          </p>
          <p>
            Mold has the same problem pointed the other way. It escalates to Class C either
            because the infestation is genuinely severe <em>or</em> because the owner failed to
            file a certification &mdash; and the public record cannot tell you which.
          </p>
        </Section>

        <Section id="refused" eyebrow="What we would not do" title="The version that scores better and is worse">
          <p>
            We also tried fitting the category weights &mdash; letting the data decide how much a
            gas violation matters against a pest violation, rather than judging it ourselves. It
            improved the model. We did not ship it.
          </p>
          <p>
            The fitted weights wanted gas dropped from 12 to 2.0 and electrical from 9 to
            <strong className="text-ink"> zero</strong>. Not because those conditions are safe:
            because they are life-threatening, the city treats them urgently, they get fixed, and
            they rarely recur. To a model asked &ldquo;will this building be cited again?&rdquo;
            that reads as harmless.
          </p>
          <p>
            <strong className="text-ink">26,300 buildings in New York currently carry an open
            electrical violation and 20,154 an open gas violation.</strong> Publishing those
            weights would have told several thousand households their building was clean because
            the danger in it was the kind that gets dealt with. The improvement was worth 0.014,
            and it is not for sale.
          </p>
          <p>
            The general lesson, if you are reading any building score: ask what it was optimised
            for. &ldquo;Will this be cited again&rdquo; and &ldquo;how bad is it to live
            here&rdquo; come apart exactly where it matters most.
          </p>
        </Section>

        <Section id="limits" eyebrow="Plainly" title="What this cannot tell you">
          <p>
            A violation exists partly because a tenant called 311. Buildings whose tenants are
            more willing or more able to complain generate more records, and no model built on
            this data can fully separate &ldquo;what is wrong&rdquo; from &ldquo;who
            complains.&rdquo; It is the reason we report where a building sits{' '}
            <em>among its own neighbourhood</em> rather than against the whole city.
          </p>
          <p>
            The score describes the building&rsquo;s present condition. It is deliberately not a
            verdict on the landlord &mdash; that is reported separately, because a clean building
            under an owner who fixes 7% of violations on time is a different proposition from a
            clean building under one who fixes 90%.
          </p>
          <p>
            And a building with no record is not a good building. It is a building the city has
            no record of, which is common for small ones. We show that as
            &ldquo;we could not find it,&rdquo; never as a good score.
          </p>
        </Section>

        <section className="border-t border-rule py-12">
          <h2 className="font-display text-2xl">Check an address</h2>
          <p className="mt-3 max-w-measure leading-relaxed text-ink-soft">
            Every figure above is applied to every building in New York. Free, no sign up.
          </p>
          <div className="mt-6 max-w-xl"><SearchBox /></div>
          <p className="mt-6 text-sm text-ink-faint">
            The full method, including every weight and what each one is for, is on{' '}
            <Link href="/how-it-works" className="underline decoration-rule underline-offset-4 hover:text-ink">
              how it works
            </Link>.
          </p>
        </section>
      </div>
    </main>
  );
}
