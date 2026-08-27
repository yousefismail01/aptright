import Link from 'next/link';
import type { Report } from '@aptright/contracts';
import { formatOverrun } from '../report/Deadline';

import type { CompareEntry } from '../../lib/compare-params';

const STAB_LABEL: Record<string, string> = {
  registered: 'Recorded stabilized',
  none_recorded: 'None recorded',
  likely: 'Likely stabilized',
  possible: 'Possible',
  unlikely: 'Unlikely',
  unknown: 'Unknown',
};

/**
 * A comparison is only useful if the reader can see which column is better at a
 * glance, so each row marks its own best value rather than leaving four numbers
 * to be mentally diffed. Rows where "best" is not meaningful -- the owner's
 * name, the nearest station -- are left unmarked rather than given a fake
 * winner.
 */
export function CompareTable({
  entries, reports, loading, onRemove,
}: {
  entries: CompareEntry[];
  reports: Record<string, Report | null>;
  loading: boolean;
  onRemove: (bbl: string) => void;
}) {
  const cols = entries.map((e) => ({ entry: e, report: reports[e.bbl] ?? null }));

  const rows: {
    label: string;
    value: (r: Report | null) => React.ReactNode;
    /** Higher or lower wins; omit when there is no better answer. */
    rank?: (r: Report | null) => number | null;
    better?: 'higher' | 'lower';
  }[] = [
    {
      label: 'Condition score',
      value: (r) => {
        const v = r?.score?.subScores.buildingCondition.value;
        return v === null || v === undefined
          ? <span className="text-ink-faint">not scored</span>
          : <span className="font-record text-3xl font-medium">{v}</span>;
      },
      rank: (r) => r?.score?.subScores.buildingCondition.value ?? null,
      better: 'higher',
    },
    {
      label: 'Compared with the neighborhood',
      value: (r) => {
        const p = r?.metrics?.worseThanPctNta;
        if (p === null || p === undefined) return <span className="text-ink-faint">too few nearby</span>;
        return (
          <>
            {p === 0 ? <strong className="text-good">lightest here</strong>
              : p === 100 ? <strong className="text-signal">heaviest here</strong>
                : <>heavier than <strong>{p}%</strong></>}
            <span className="block text-xs text-ink-faint">{r?.metrics?.nta}</span>
          </>
        );
      },
      rank: (r) => r?.metrics?.worseThanPctNta ?? null,
      better: 'lower',
    },
    {
      label: 'Open hazardous violations',
      value: (r) => {
        const m = r?.metrics;
        if (!m) return <span className="text-ink-faint">no record</span>;
        const n = m.openViolationsB + m.openViolationsC;
        return <span className={`font-record ${n > 0 ? 'text-signal' : 'text-good'}`}>{n}</span>;
      },
      rank: (r) => r?.metrics ? r.metrics.openViolationsB + r.metrics.openViolationsC : null,
      better: 'lower',
    },
    {
      label: 'Past the city deadline',
      value: (r) => {
        if (!r) return <span className="text-ink-faint">no record</span>;
        const c = r.openHazardous;
        if (c.overdue === 0) return <span className="text-good">none</span>;
        return (
          <>
            <span className="font-record text-signal">{c.overdue}</span>
            <span className="block text-xs text-ink-faint">
              median {formatOverrun(c.overdueMedianDays ?? 0).replace(' over', '')} over
            </span>
          </>
        );
      },
      rank: (r) => r?.openHazardous.overdue ?? null,
      better: 'lower',
    },
    {
      label: 'Fixed on time',
      value: (r) => {
        const c = r?.metrics?.cureRate;
        return c === null || c === undefined
          ? <span className="text-ink-faint">too few to say</span>
          : <>{Math.round(c * 100)}%<span className="block text-xs text-ink-faint">of {r?.metrics?.cureRateN.toLocaleString()}</span></>;
      },
      rank: (r) => r?.metrics?.cureRate ?? null,
      better: 'higher',
    },
    {
      label: 'Rent stabilization',
      value: (r) => {
        const s = r?.rentStabilization;
        if (!s) return <span className="text-ink-faint">no record</span>;
        return (
          <>
            {STAB_LABEL[s.status]}
            {s.latestUnits !== null && s.latestUnits > 0 && (
              <span className="block text-xs text-ink-faint">
                {s.totalUnits && s.totalUnits >= s.latestUnits
                  ? `${s.latestUnits} of ${s.totalUnits} in ${s.latestYear}`
                  : `${s.latestUnits} recorded in ${s.latestYear}`}
              </span>
            )}
          </>
        );
      },
    },
    {
      label: 'Nearest train',
      value: (r) => {
        const s = r?.location?.stations[0];
        if (!s) return <span className="text-ink-faint">none within a walk</span>;
        return (
          <>
            {s.routes.join(' ')}
            <span className="block text-xs text-ink-faint">
              {s.stopName} · ~{s.walkMinutes} min
            </span>
          </>
        );
      },
    },
    {
      label: 'Subway lines nearby',
      value: (r) => r?.location ? r.location.linesNearby.length : <span className="text-ink-faint">none</span>,
      rank: (r) => r?.location?.linesNearby.length ?? null,
      better: 'higher',
    },
    {
      label: 'Owner on file',
      value: (r) => {
        const m = r?.metrics;
        if (!m?.headOfficerName) return <span className="text-ink-faint">not registered</span>;
        return (
          <>
            <span className="block truncate">{m.headOfficerName}</span>
            {r?.landlord && r.landlord.buildingCount > 1 && (
              <span className="block text-xs text-ink-faint">
                named on {r.landlord.buildingCount} buildings
              </span>
            )}
          </>
        );
      },
    },
    {
      label: 'Built',
      value: (r) => r?.metrics?.yearBuilt ?? <span className="text-ink-faint">not on file</span>,
    },
  ];

  function bestIndex(row: (typeof rows)[number]): number | null {
    if (!row.rank || !row.better) return null;
    const vals = cols.map((c) => row.rank!(c.report));
    const present = vals.filter((v): v is number => v !== null);
    if (present.length < 2) return null;
    const target = row.better === 'higher' ? Math.max(...present) : Math.min(...present);
    // A tie has no winner worth highlighting.
    if (present.filter((v) => v === target).length > 1) return null;
    return vals.findIndex((v) => v === target);
  }

  return (
    <div>
      {cols.length > 1 && (
        <p className="eyebrow mb-2 flex items-center gap-1.5 sm:hidden" aria-hidden>
          Swipe to compare
          <span className="text-ink-mute">&rarr;</span>
        </p>
      )}
      <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-sm">
        <caption className="sr-only">Buildings compared side by side</caption>
        <thead>
          <tr>
            <th scope="col" className="w-44 border-b border-rule px-3 py-3 text-left align-bottom">
              <span className="eyebrow">Building</span>
            </th>
            {cols.map((c) => (
              <th
                key={c.entry.bbl}
                scope="col"
                className="border-b border-rule px-3 py-3 text-left align-bottom"
              >
                <span className="font-display block text-lg leading-tight">
                  {c.entry.label.replace(/,\s*(New York|Bronx|Brooklyn|Queens|Staten Island).*$/i, '')}
                </span>
                <button
                  type="button"
                  onClick={() => onRemove(c.entry.bbl)}
                  className="mt-1 text-xs text-ink-faint underline underline-offset-2 hover:text-signal"
                >
                  remove
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const best = bestIndex(row);
            return (
              <tr key={row.label} className="border-b border-rule last:border-b-0">
                <th scope="row" className="px-3 py-4 text-left align-top font-normal text-ink-soft">
                  {row.label}
                </th>
                {cols.map((c, i) => (
                  <td
                    key={c.entry.bbl}
                    className={`px-3 py-4 align-top ${best === i ? 'bg-good-soft' : ''}`}
                  >
                    {loading && !c.report
                      ? <span className="placeholder block h-4 w-16" />
                      : row.value(c.report)}
                    {best === i && (
                      <span className="eyebrow mt-1 block !text-[0.55rem] !text-good">best here</span>
                    )}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
    </div>
  );
}
