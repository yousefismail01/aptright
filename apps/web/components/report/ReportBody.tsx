'use client';

import type { Report } from '@aptscore/contracts';
import { Verdict } from './Verdict';
import { Panel } from './Panel';
import { RedFlags } from './RedFlags';
import { ScoreBar } from './ScoreBar';
import { RentStabilization } from './RentStabilization';
import { Landlord } from './Landlord';
import { Explore } from './Explore';
import { Complaints } from './Complaints';
import { TrendPanel } from './TrendPanel';
import { LazyViolations } from './LazyViolations';
import { DataQuality } from './DataQuality';
import { ShareBar } from './ShareBar';
import { SaveButton } from '../SaveButton';

/**
 * The report itself, so every route that shows one renders the same thing
 * rather than two stacks that drift apart.
 */
export function ReportBody({ report }: { report: Report }) {
  return (
    <div className="space-y-4">
      <Verdict report={report} />

      {/* Directly under the verdict, because that is the moment somebody
          decides to keep this building or put it beside another one. */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="sm:w-56"><SaveButton report={report} /></div>
        <div className="min-w-0 flex-1"><ShareBar report={report} /></div>
      </div>

      <RedFlags report={report} />

      {/* Two columns from the large breakpoint up. The verdict and the evidence
          stay in the main column; the things a reader glances at rather than
          reads -- the score, what to do next, where it all came from -- move to
          a rail that follows them down the page. On a phone it collapses back
          to one column in the same order. */}
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-5">
        {/* One sheet, divided. Eleven separate cards made a legal record look
            like a metrics dashboard; hairlines between sections of a single
            document say the opposite, which is what this data actually is. */}
        <div className="sheet sheet-divided">

      {report.score && (
        <Panel
          title="Building condition"
          tone={scoreTone(report.score.subScores.buildingCondition.value)}
          summary={conditionSummary(report)}
        >
          <ScoreBar
            score={report.score}
            nta={report.metrics?.nta}
            sampleSize={report.metrics?.ntaSampleSize}
          />
        </Panel>
      )}

      {report.trend.years.length > 0 && (
        <Panel
          title="Getting better or worse"
          tone={report.trend.direction === 'improving' ? 'good'
            : report.trend.direction === 'worsening' ? 'signal' : 'neutral'}
          summary={trendSummary(report)}
        >
          <TrendPanel report={report} />
        </Panel>
      )}

      {report.rentStabilization && (
        <Panel
          title="Rent regulation"
          tone={report.rentStabilization.status === 'registered' ? 'good' : 'neutral'}
          summary={stabilizationSummary(report)}
        >
          <RentStabilization stab={report.rentStabilization} />
        </Panel>
      )}

      {report.landlord && (
        <Panel
          title="The owner"
          tone={
            report.landlord.cureRate !== null &&
            report.benchmarks?.cureRate?.median != null &&
            report.landlord.cureRate < report.benchmarks.cureRate.median
              ? 'caution'
              : 'neutral'
          }
          summary={`${report.landlord.headOfficerName} · named on ${report.landlord.buildingCount} buildings`}
        >
          <Landlord
            landlord={report.landlord}
            cureMedian={report.benchmarks?.cureRate?.median ?? null}
          />
        </Panel>
      )}

      {(report.metrics?.complaints3yr !== null
        || report.metrics?.evictionsTotal !== null) && (
        <Panel
          title="Complaints and evictions"
          tone={complaintsTone(report)}
          summary={complaintsSummary(report)}
        >
          <Complaints report={report} />
        </Panel>
      )}

      {report.location && (
        <Panel title="Around here" summary={locationSummary(report)}>
          <Explore
            location={report.location}
            area={report.metrics?.nta ?? null}
            lat={report.address.lat}
            lon={report.address.lon}
            label={report.address.label.replace(/, USA$/, '')}
          />
        </Panel>
      )}

      {report.unit && (
        <Panel
          title={`Apartment ${report.unit}`}
          tone="neutral"
          summary="Violations recorded against this unit"
        >
          <LazyViolations
            report={report}
            which="unit"
            title={`Recorded for apartment ${report.unit}`}
            emptyMessage={`Nothing on file for apartment ${report.unit}.`}
          />
        </Panel>
      )}

      <Panel
        title="Violation history"
        empty={report.violations.totalOnFile === 0}
        summary={report.violations.totalOnFile === 0
          ? 'Nothing on file for this building'
          : `${report.violations.totalOnFile.toLocaleString()} on file, newest first`}
      >
        <LazyViolations
          report={report}
          which="building"
          title={report.unit ? 'Elsewhere in the building' : 'Violation history'}
          emptyMessage="No violations on file for this building."
        />
      </Panel>

      <Panel
        weight="appendix"
        title="What we don’t know"
        empty={report.dataQuality.length === 0}
        summary={report.dataQuality.length === 0
          ? 'Nothing about this record needs qualifying'
          : `${report.dataQuality.length} note${report.dataQuality.length === 1 ? '' : 's'} on the limits of this data`}
      >
        <DataQuality notices={report.dataQuality} />
      </Panel>


        </div>

        {/* One card, not three. A rail taller than the gap between the header
            and the footer runs out of sticky travel and gets dragged off the
            top, then snaps back the moment a panel beside it expands. Keeping
            it compact is what makes its position stable. */}
        <aside className="report-rail mt-4 lg:mt-0">
          <AtAGlance report={report} />
        </aside>
      </div>
    </div>
  );
}

/**
 * The rail. Numbers a reader checks at a glance rather than reads through, kept
 * in view while they scroll the evidence.
 */
function AtAGlance({ report }: { report: Report }) {
  const m = report.metrics;
  const score = report.score?.subScores.buildingCondition.value ?? null;
  const openHaz = m ? m.openViolationsB + m.openViolationsC : 0;
  const stab = report.rentStabilization;

  const rows: [string, string, string][] = !m ? [] : [
    ['Condition', score === null ? 'not scored' : `${score}/100`,
      score === null ? 'text-ink-faint' : score >= 75 ? 'text-good' : score >= 50 ? 'text-caution' : 'text-signal'],
    ['Open hazardous', openHaz.toLocaleString(), openHaz > 0 ? 'text-signal' : 'text-good'],
    ['Fixed on time', m.cureRate === null ? 'too few' : `${Math.round(m.cureRate * 100)}%`, 'text-ink'],
    ['Rent stabilized',
      stab?.latestUnits ? `${stab.latestUnits} units` : 'none registered',
      stab?.latestUnits ? 'text-good' : 'text-ink-faint'],
  ];

  return (
    <section className="sheet p-5">
      {rows.length > 0 && (
        <>
          <p className="eyebrow">At a glance</p>
          <dl className="mt-2 divide-y divide-rule-soft">
            {rows.map(([k, v, tone]) => (
              <div key={k} className="flex items-baseline justify-between gap-3 py-1.5">
                <dt className="text-sm text-ink-soft">{k}</dt>
                <dd className={`font-record text-sm ${tone}`}>{v}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------------------
   One-line summaries for each collapsed panel. Most readers will never see more
   of a section than this, so each has to carry the finding on its own.
--------------------------------------------------------------------------- */

function trendSummary(report: Report) {
  const t = report.trend;
  if (t.direction === 'unknown' || t.changePoints === null) {
    return 'Too few violations have reached their deadline to compare';
  }
  const now = Math.round((t.recentRate ?? 0) * 100);
  const before = Math.round((t.priorRate ?? 0) * 100);
  if (t.direction === 'steady') return `Fixing ${now}% on time, about the same as before`;
  return t.direction === 'improving'
    ? `Fixing ${now}% on time, up from ${before}%`
    : `Fixing ${now}% on time, down from ${before}%`;
}

function complaintsTone(report: Report) {
  const m = report.metrics;
  if (!m) return 'neutral' as const;
  if (m.evictionsTotal && m.evictionsTotal > 0) return 'signal' as const;
  if (m.complaintsEmergency3yr && m.complaintsEmergency3yr > 0) return 'caution' as const;
  return 'neutral' as const;
}

function complaintsSummary(report: Report) {
  const m = report.metrics;
  if (!m) return 'No records loaded';
  const bits: string[] = [];
  if (m.complaints3yr !== null) {
    bits.push(`${m.complaints3yr.toLocaleString()} complaint${m.complaints3yr === 1 ? '' : 's'} in 3 years`);
  }
  if (m.evictionsTotal !== null) {
    bits.push(m.evictionsTotal === 0
      ? 'no evictions on record'
      : `${m.evictionsTotal} eviction${m.evictionsTotal === 1 ? '' : 's'} since 2017`);
  }
  return bits.join(' · ') || 'No records loaded';
}

function scoreTone(v: number | null) {
  if (v === null) return 'neutral' as const;
  if (v >= 75) return 'good' as const;
  if (v >= 50) return 'caution' as const;
  return 'signal' as const;
}

function conditionSummary(report: Report) {
  const pct = report.score?.subScores.buildingCondition.percentile;
  const nta = report.metrics?.nta;
  if (pct === null || pct === undefined || !nta) {
    return 'Weighted by severity, recency and whether it was fixed';
  }
  if (pct === 0) return `Lightest record of any building in ${nta}`;
  if (pct === 100) return `Heaviest record of any building in ${nta}`;
  return `Heavier than ${pct}% of buildings in ${nta}`;
}

function stabilizationSummary(report: Report) {
  const s = report.rentStabilization;
  if (!s) return '';
  if (s.status === 'registered' && s.latestUnits) {
    return s.totalUnits && s.totalUnits >= s.latestUnits
      ? `${s.latestUnits} of ${s.totalUnits} apartments registered stabilized for ${s.latestYear}`
      : `${s.latestUnits} apartments registered stabilized for ${s.latestYear}`;
  }
  if (s.status === 'likely') return 'Age and size suggest the building is stabilized';
  if (s.status === 'none_recorded') return 'No stabilized apartments registered';
  if (s.status === 'unlikely') return 'Unlikely to be stabilized';
  return 'Not enough on file to say';
}

function locationSummary(report: Report) {
  const l = report.location;
  if (!l || l.stations.length === 0) return 'No subway within a 20 minute walk';
  const s = l.stations[0]!;
  return `${s.routes.join('/')} about ${s.walkMinutes} min away · ${l.linesNearby.length} lines nearby`;
}
