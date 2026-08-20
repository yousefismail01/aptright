import Link from 'next/link';

/**
 * A real report, shown rather than described.
 *
 * The landing page explained what a report contains across three cards, which
 * asks people to imagine the product instead of seeing it. This is an actual
 * building from the data, rendered in the same components' visual language, and
 * it links through to the live version so nothing here is a mock-up of
 * something that does not exist.
 *
 * Figures are hardcoded on purpose: the homepage should not wait on a database
 * query, and this building's record is stable enough that a periodic check is
 * cheaper than making the front page dynamic. The link goes to the live report,
 * which is always current.
 */
const SAMPLE_HREF =
  '/report?bbl=1020780011&label=543+WEST+146+STREET%2C+New+York%2C+NY%2C+USA'
  + '&lat=40.826817&lon=-73.948861&bin=1061959';

export function SampleReport() {
  return (
    <figure className="overflow-hidden rounded-sm border border-rule bg-paper-raised shadow-lift">
      <div className="h-1.5 w-full bg-signal" aria-hidden />
      <div className="p-6">
        <p className="eyebrow">Serious concerns</p>
        <div className="mt-1.5 flex items-start justify-between gap-4">
          <h3 className="font-display text-2xl leading-tight md:text-3xl">
            Go in with your eyes open
          </h3>
          <div className="shrink-0 text-right">
            <div className="font-display text-3xl leading-none text-signal">43</div>
            <div className="eyebrow !text-[0.55rem]">out of 100</div>
          </div>
        </div>
        <p className="mt-3 text-[0.95rem] leading-relaxed text-ink-soft">
          109 open hazardous violations, against a typical 3 nearby. On the other hand, fixes 7%
          of violations on time, better than most landlords nearby.
        </p>
        <p className="mt-3 font-mono text-[0.7rem] text-ink-faint">
          543 WEST 146 STREET · 43 apartments · built 1920
        </p>
      </div>

      <div className="grid gap-px border-t border-rule bg-rule sm:grid-cols-2">
        <div className="bg-paper-raised p-4">
          <p className="eyebrow !text-good">In its favor</p>
          <ul className="mt-2 space-y-1 text-sm">
            <li className="flex gap-2"><span className="text-good">+</span>41 apartments here are rent stabilized</li>
            <li className="flex gap-2"><span className="text-good">+</span>1 train about 2 minutes away</li>
          </ul>
        </div>
        <div className="bg-paper-raised p-4">
          <p className="eyebrow !text-signal">Against it</p>
          <ul className="mt-2 space-y-1 text-sm">
            <li className="flex gap-2"><span className="text-signal">−</span>109 open hazardous violations</li>
            <li className="flex gap-2"><span className="text-signal">−</span>Heavier record than 98% of the neighborhood</li>
          </ul>
        </div>
      </div>

      <div className="border-t border-rule bg-paper-sunk/60 p-4">
        <p className="eyebrow">Ask at the viewing</p>
        <ol className="mt-2 space-y-1.5 text-sm">
          <li className="flex gap-2.5">
            <span className="font-mono text-xs text-ink-faint">1</span>
            <span>There is an open lead paint violation from February. Ask when it will be corrected.</span>
          </li>
          <li className="flex gap-2.5">
            <span className="font-mono text-xs text-ink-faint">2</span>
            <span>Ask whether this apartment is rent stabilized, and get it in writing.</span>
          </li>
        </ol>
      </div>

      <figcaption className="border-t border-rule px-4 py-3 text-xs text-ink-faint">
        A real building in Hamilton Heights.{' '}
        <Link href={SAMPLE_HREF} className="underline decoration-rule underline-offset-4 hover:text-ink">
          Open the full report
        </Link>
      </figcaption>
    </figure>
  );
}
