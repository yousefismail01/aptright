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
export function Landlord({ landlord }: { landlord: LandlordPortfolio }) {
  const {
    headOfficerName, buildingCount, totalUnits, openHazardous,
    cureRate, cureRateN, notableBuildings,
  } = landlord;

  const cureTone =
    cureRate === null ? 'text-ink-soft'
      : cureRate >= 0.6 ? 'text-good'
        : cureRate >= 0.3 ? 'text-caution'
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
            v: totalUnits ? totalUnits.toLocaleString() : '—',
            tone: '',
          },
          {
            k: 'Open hazardous',
            v: openHazardous.toLocaleString(),
            tone: openHazardous > 0 ? 'text-signal' : 'text-good',
          },
          {
            k: 'Fixed on time',
            v: cureRate === null ? '—' : `${Math.round(cureRate * 100)}%`,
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
          Across every building in this portfolio, {Math.round(cureRate * 100)}% of violations were
          corrected before the city&rsquo;s deadline, out of {cureRateN.toLocaleString()} where the
          deadline has passed.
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
        Grouped by the head officer each building&rsquo;s HPD registration names — the individual
        the city requires every owner, including an LLC, to identify. Buildings are matched by that
        name alone, so two people with the same name appear as one portfolio, and one person
        registered under two spellings appears as two. It shows who the filings point to, not who
        holds title.
      </p>
    </section>
  );
}
