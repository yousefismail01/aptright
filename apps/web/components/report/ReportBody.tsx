'use client';

import type { Report } from '@aptscore/contracts';
import { Verdict } from './Verdict';
import { Panel } from './Panel';
import { RedFlags } from './RedFlags';
import { ScoreBar } from './ScoreBar';
import { RentStabilization } from './RentStabilization';
import { Landlord } from './Landlord';
import { Explore } from './Explore';
import { ViolationsTable } from './ViolationsTable';
import { DataQuality } from './DataQuality';
import { Sources } from './Sources';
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
      <SaveButton report={report} />
      <RedFlags report={report} />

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

      {report.location && (
        <Panel title="Around here" summary={locationSummary(report)}>
          <Explore location={report.location} area={report.metrics?.nta ?? null} />
        </Panel>
      )}

      {report.unit && (
        <Panel
          title={`Apartment ${report.unit}`}
          tone={report.violations.unit.length > 0 ? 'caution' : 'good'}
          summary={
            report.violations.unit.length > 0
              ? `${report.violations.unit.length} violations recorded for this unit`
              : 'Nothing on file for this unit'
          }
        >
          <ViolationsTable
            title={`Recorded for apartment ${report.unit}`}
            violations={report.violations.unit}
            emptyMessage={`Nothing on file for apartment ${report.unit}.`}
          />
        </Panel>
      )}

      <Panel
        title="Violation history"
        summary={`${report.violations.totalOnFile.toLocaleString()} on file, newest first`}
      >
        <ViolationsTable
          title={report.unit ? 'Elsewhere in the building' : 'Violation history'}
          violations={report.violations.building}
          emptyMessage="No violations on file for this building."
          totalOnFile={report.violations.totalOnFile}
        />
      </Panel>

      <Panel
        title="What we don’t know"
        summary={`${report.dataQuality.length} note${report.dataQuality.length === 1 ? '' : 's'} on the limits of this data`}
      >
        <DataQuality notices={report.dataQuality} />
      </Panel>

      <Panel
        title="Where this comes from"
        summary={`${report.sources.length} city datasets, refreshed daily`}
      >
        <Sources sources={report.sources} />
      </Panel>

      <ShareBar report={report} />
    </div>
  );
}

/* ---------------------------------------------------------------------------
   One-line summaries for each collapsed panel. Most readers will never see more
   of a section than this, so each has to carry the finding on its own.
--------------------------------------------------------------------------- */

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
      ? `${s.latestUnits} of ${s.totalUnits} apartments stabilized on the ${s.latestYear} tax bill`
      : `${s.latestUnits} apartments stabilized on the ${s.latestYear} tax bill`;
  }
  if (s.status === 'likely') return 'Age and size suggest the building is stabilized';
  if (s.status === 'none_recorded') return 'No stabilized apartments on the latest tax bill';
  if (s.status === 'unlikely') return 'Unlikely to be stabilized';
  return 'Not enough on file to say';
}

function locationSummary(report: Report) {
  const l = report.location;
  if (!l || l.stations.length === 0) return 'No subway within a 20 minute walk';
  const s = l.stations[0]!;
  return `${s.routes.join('/')} about ${s.walkMinutes} min away · ${l.linesNearby.length} lines nearby`;
}
