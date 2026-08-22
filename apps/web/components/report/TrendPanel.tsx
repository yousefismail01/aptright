import type { Report, TrendYear } from '@aptscore/contracts';
import { Provenance } from './Provenance';

/**
 * DIRECTION OF TRAVEL.
 *
 * Every other figure on a report is a snapshot. This is the only one that
 * answers "and is it getting better or worse", which is the question a totals
 * column cannot reach: two buildings with the same open count are different
 * places to live if one is climbing out and the other is sliding.
 *
 * THE BAR IS THE RATE, NOT THE COUNT. Drawing violations per year would make a
 * quiet inspection year look like a good year. The fill is the share of that
 * year's citations corrected inside the deadline HPD itself set, so inspection
 * volume divides out of it; the count sits beside it as context in the machine
 * voice, where a reader can weigh it without it driving the picture.
 *
 * A year whose sample is too thin gets no bar at all rather than a bar built on
 * three records.
 */

const MIN_YEAR_SAMPLE = 5;

const TONE = {
  improving: {
    label: 'Improving',
    edge: 'sheet-tab-good',
    text: 'text-good',
    line: 'Repairs are landing inside the city’s deadline more often than they used to.',
  },
  worsening: {
    label: 'Getting worse',
    edge: 'sheet-tab-signal',
    text: 'text-signal',
    line: 'Repairs are landing inside the city’s deadline less often than they used to.',
  },
  steady: {
    label: 'About the same',
    edge: '',
    text: 'text-ink',
    line: 'The share fixed on time has not moved much either way.',
  },
  unknown: {
    label: 'Not enough to say',
    edge: '',
    text: 'text-ink-faint',
    line: 'Too few violations have reached their deadline to compare one period against another.',
  },
} as const;

export function TrendPanel({ report }: { report: Report }) {
  const { trend } = report;
  if (trend.years.length === 0) return null;

  const tone = TONE[trend.direction];
  const maxIssued = Math.max(...trend.years.map((y) => y.issued), 1);

  return (
    <section aria-labelledby="trend-heading" className="p-6">
      <p className={`eyebrow ${trend.direction === 'unknown' ? '' : `!${tone.text}`}`}>
        Direction of travel
      </p>
      <h2 id="trend-heading" className="font-display mt-1 text-2xl leading-tight">
        {tone.label}
      </h2>

      {trend.changePoints !== null && trend.direction !== 'unknown' && (
        <p className="mt-3 text-[1.05rem] leading-snug">
          {Math.round((trend.priorRate ?? 0) * 100)}% of violations were fixed on time
          before, <strong className={`font-record ${tone.text}`}>
            {Math.round((trend.recentRate ?? 0) * 100)}%
          </strong> in the last two full years.{' '}
          <span className="text-ink-soft">{tone.line}</span>
        </p>
      )}
      {trend.direction === 'unknown' && (
        <p className="mt-3 text-[1.05rem] leading-snug text-ink-soft">{tone.line}</p>
      )}

      <ol className="mt-5 space-y-2">
        {trend.years.map((y) => <YearRow key={y.year} year={y} maxIssued={maxIssued} />)}
      </ol>

      <Provenance>
        Each bar is the share of that year&rsquo;s violations corrected before the deadline HPD
        set for it, counting only those whose deadline has passed and excluding ones the city
        withdrew. The current year is left out: in the middle of a year most citations have not
        reached their deadline, which would read as a collapse that has not happened. Violation
        counts are shown for context but are not the measure, because how many an inspector writes
        depends partly on how often one visits.
      </Provenance>
    </section>
  );
}

function YearRow({ year: y, maxIssued }: { year: TrendYear; maxIssued: number }) {
  const thin = y.assessable < MIN_YEAR_SAMPLE;
  const rate = thin ? null : y.onTime / y.assessable;

  return (
    <li className="flex items-center gap-3">
      <span className="font-record w-10 shrink-0 text-xs text-ink-faint">{y.year}</span>

      <span className="relative h-2.5 min-w-0 flex-1 overflow-hidden rounded-sm bg-paper-well">
        {rate !== null && (
          <span
            className="absolute inset-y-0 left-0 bg-good"
            style={{ width: `${Math.max(rate * 100, rate > 0 ? 2 : 0)}%` }}
            aria-hidden
          />
        )}
      </span>

      <span className={`font-record w-10 shrink-0 text-right text-xs ${
        rate === null ? 'text-ink-mute'
          : rate >= 0.5 ? 'text-good' : rate > 0 ? 'text-caution' : 'text-signal'
      }`}
      >
        {rate === null ? '—' : `${Math.round(rate * 100)}%`}
      </span>

      {/* Volume, sized against the building's own worst year so the reader can
          see whether a good rate came off two citations or two hundred. */}
      <span className="hidden w-24 shrink-0 items-center gap-1.5 sm:flex" title={`${y.issued} issued`}>
        <span className="h-1 flex-1 rounded-sm bg-paper-well">
          <span
            className="block h-1 rounded-sm bg-ink-mute"
            style={{ width: `${(y.issued / maxIssued) * 100}%` }}
          />
        </span>
        <span className="font-record text-[0.6875rem] text-ink-faint">{y.issued}</span>
      </span>
    </li>
  );
}
