import type { RentStabilization as Stab } from '@aptscore/contracts';
import { Provenance } from './Provenance';

const HEADLINE: Record<Stab['status'], string> = {
  registered: 'Rent-stabilized apartments are registered here',
  none_recorded: 'No rent-stabilized apartments registered here',
  likely: 'This building is likely rent stabilized',
  possible: 'Rent stabilization is possible here',
  unlikely: 'This building is unlikely to be rent stabilized',
  unknown: 'We can’t tell whether this building is rent stabilized',
};

const TONE: Record<Stab['status'], string> = {
  registered: 'text-good',
  none_recorded: 'text-ink-soft',
  likely: 'text-good',
  possible: 'text-caution',
  unlikely: 'text-ink-soft',
  unknown: 'text-ink-soft',
};

const DOT: Record<string, string> = {
  positive: 'bg-good',
  warning: 'bg-caution',
  negative: 'bg-ink-faint',
  neutral: 'bg-rule',
};

export function RentStabilization({ stab }: { stab: Stab }) {
  const { status, latestUnits, latestYear, totalUnits, series, sourceUrl, reasons } = stab;
  const max = Math.max(1, ...series.map((s) => s.units));

  return (
    <section
      aria-labelledby="stab-heading"
      className="p-6"
    >
      <p className="eyebrow">Rent regulation</p>
      <h2 id="stab-heading" className={`font-display mt-1 text-2xl leading-tight ${TONE[status]}`}>
        {HEADLINE[status]}
      </h2>

      {status === 'registered' && latestUnits !== null && (
        <p className="mt-4 text-[1.05rem] leading-relaxed">
          <strong className="font-display text-3xl text-good">{latestUnits}</strong>{' '}
          {totalUnits && totalUnits >= (latestUnits ?? 0) ? (
            <>of this building&rsquo;s {totalUnits} apartments were registered as rent stabilized
              for {latestYear}.</>
          ) : (
            <>apartments were registered as rent stabilized for {latestYear}.</>
          )}
        </p>
      )}

      {/* The trend is the point: a shrinking count is what deregulation looks
          like in the record. Plain bars, because six numbers do not need a
          charting library. */}
      {series.length > 1 && (
        <div className="mt-5">
          <p className="eyebrow">Registered each year</p>
          <ul className="mt-3 flex items-end gap-2">
            {series.map((s) => (
              <li key={s.year} className="flex flex-1 flex-col items-center gap-1.5">
                <span className="font-mono text-xs text-ink-soft">{s.units}</span>
                <span
                  className="w-full rounded-t-sm bg-good/70"
                  style={{ height: `${Math.max(4, (s.units / max) * 64)}px` }}
                />
                <span className="font-mono text-[0.65rem] text-ink-faint">
                  {String(s.year).slice(2)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* The headline already states the recorded figure, so repeating it as a
          bullet said the same thing three times on one card. */}
      <ul className="mt-5 space-y-2.5 border-t border-rule pt-4">
        {reasons
          .filter((r) => !(status === 'registered' && r.tone === 'positive' && /tax bill/.test(r.text)))
          .map((r, i) => (
          <li key={i} className="flex gap-3 text-sm leading-relaxed">
            <span aria-hidden className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT[r.tone]}`} />
            <span className="text-ink-soft">{r.text}</span>
          </li>
          ))}
      </ul>

      {/* The single most important sentence on this card. */}
      <div className="mt-5 rounded-lg border border-dashed border-rule p-4">
        <p className="text-sm leading-relaxed text-ink-soft">
          <strong className="text-ink">This describes the building, not one apartment.</strong>{' '}
          Only the state can tell you about a specific unit, and it does that free.
        </p>
        <p className="mt-3 text-sm leading-relaxed text-ink-soft">
          It is also a count of what the owner <em>registered</em>, not of what the law entitles
          you to. About 29% of pre-1974 buildings with six or more apartments have no registration
          on file at all, and a unit can be stabilized without appearing here.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          <a
            href="https://portal.hcr.ny.gov/app/ask"
            target="_blank"
            rel="noreferrer"
            className="rounded-lg border border-ink px-3.5 py-1.5 text-sm font-medium
                       transition-colors hover:bg-ink hover:text-paper"
          >
            Ask HCR about this apartment ↗
          </a>
          {sourceUrl && (
            <a
              href={sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-rule px-3.5 py-1.5 text-sm text-ink-soft
                         transition-colors hover:border-ink hover:text-ink"
            >
              See the tax statement ↗
            </a>
          )}
        </div>
      </div>
    </section>
  );
}
