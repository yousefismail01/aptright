import type { LandlordPortfolio } from '@aptscore/contracts';

/**
 * The owner's record across their whole portfolio.
 *
 * Where a landlord holds twenty buildings and corrects almost nothing on time
 * across all of them, that pattern predicts a tenancy better than one
 * building's violation count. Everything here is an aggregate of public
 * filings, stated with counts; we do not characterise the person, and the
 * heading says "filings name" rather than "owns" because the grouping is by
 * name and cannot prove ownership.
 */
export function Landlord({
  landlord, cureMedian,
}: { landlord: LandlordPortfolio; cureMedian?: number | null }) {
  const {
    headOfficerName, buildingCount, totalUnits, openHazardous,
    cureRate, cureRateN, notableBuildings,
  } = landlord;

  // Judged against peers, not against an absolute anyone made up. 43% of
  // buildings in this city fix nothing on time and the median is under 3%, so
  // colouring an 8% rate red would call an ordinary landlord a bad one.
  const cureTone =
    cureRate === null || cureMedian === null || cureMedian === undefined
      ? 'text-ink-soft'
      : cureRate >= cureMedian * 3 ? 'text-good'
        : cureRate >= cureMedian ? 'text-caution'
          : 'text-signal';

  return (
    <section
      aria-labelledby="landlord-heading"
      className="rounded-sm border border-rule bg-paper-raised p-6 shadow-card"
    >
      <p className="eyebrow">The owner&rsquo;s wider record</p>
      <h2 id="landlord-heading" className="font-display mt-1 text-2xl leading-tight">
        HPD filings name {headOfficerName} on {buildingCount} buildings
      </h2>

      <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-sm border border-rule bg-rule sm:grid-cols-4">
        {[
          { k: 'Buildings', v: buildingCount.toLocaleString(), tone: '' },
          {
            k: 'Apartments',
            v: totalUnits ? totalUnits.toLocaleString() : 'not on file',
            tone: '',
          },
          {
            k: 'Open hazardous',
            v: openHazardous.toLocaleString(),
            tone: openHazardous > 0 ? 'text-signal' : 'text-good',
          },
          {
            k: 'Fixed on time',
            v: cureRate === null ? 'too few' : `${Math.round(cureRate * 100)}%`,
            tone: cureTone,
          },
        ].map((s) => (
          <div key={s.k} className="bg-paper-raised px-4 py-3">
            <dt className="eyebrow !text-[0.6rem]">{s.k}</dt>
            <dd className={`font-display mt-1 text-2xl ${s.tone}`}>{s.v}</dd>
          </div>
        ))}
      </dl>

      {cureRate !== null && (
        <p className="mt-4 text-[0.95rem] leading-relaxed">
          {Math.round(cureRate * 100)}% of violations across this portfolio were fixed before the
          city&rsquo;s deadline, of {cureRateN.toLocaleString()} where the deadline has passed.
          {cureMedian !== null && cureMedian !== undefined && (
            <span className="text-ink-soft">
              {' '}A typical landlord manages {Math.round(cureMedian * 100)}%.
            </span>
          )}
        </p>
      )}

      {notableBuildings.length > 0 && (
        <div className="mt-5 border-t border-rule pt-4">
          <p className="eyebrow">Their heaviest records elsewhere</p>
          <ul className="mt-3 divide-y divide-rule">
            {notableBuildings.map((b) => (
              <li key={b.bbl} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    {b.address ?? `BBL ${b.bbl}`}
                  </span>
                  <span className="font-mono text-xs text-ink-faint">
                    {b.unitCountRes ? `${b.unitCountRes} apartments` : `BBL ${b.bbl}`}
                    {b.worseThanPctNta !== null && ` · heavier than ${b.worseThanPctNta}% nearby`}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className={`font-mono text-sm ${b.openHazardous > 0 ? 'text-signal' : 'text-ink-faint'}`}>
                    {b.openHazardous}
                  </span>
                  <span className="block text-[0.7rem] text-ink-faint">open hazardous</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-5 border-t border-rule pt-4 text-xs leading-relaxed text-ink-faint">
        Grouped by the head officer named on each building&rsquo;s HPD registration. That is the
        person the city makes every owner name, including an LLC. We match on that name alone, so
        two people who share a name show up as one owner, and one person filed under two spellings
        shows up as two. This is who the paperwork points to, not who holds title.
      </p>
    </section>
  );
}
