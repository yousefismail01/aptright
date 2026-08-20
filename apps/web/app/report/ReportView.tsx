'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { Report, ReportResponse } from '@aptscore/contracts';
import { SearchBox } from '../../components/SearchBox';
import { CompactSearch } from '../../components/CompactSearch';
import { Verdict } from '../../components/report/Verdict';
import { Panel } from '../../components/report/Panel';
import { RedFlags } from '../../components/report/RedFlags';
import { ScoreBar } from '../../components/report/ScoreBar';
import { Location } from '../../components/report/Location';
import { Landlord } from '../../components/report/Landlord';
import { RentStabilization } from '../../components/report/RentStabilization';
import { ViolationsTable } from '../../components/report/ViolationsTable';
import { DataQuality } from '../../components/report/DataQuality';
import { Sources } from '../../components/report/Sources';
import { ReportSkeleton } from '../../components/report/ReportSkeleton';
import { ShareBar } from '../../components/report/ShareBar';

export function ReportView() {
  const params = useSearchParams();
  const bbl = params.get('bbl');
  const label = params.get('label');
  const lat = Number(params.get('lat'));
  const lon = Number(params.get('lon'));
  const bin = params.get('bin');
  const unit = params.get('unit') ?? '';

  const [report, setReport] = useState<Report | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!bbl || !label || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      setState('idle');
      setReport(null);
      return;
    }
    let cancelled = false;
    setState('loading');
    setReport(null);
    (async () => {
      try {
        const res = await fetch('/api/report', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            suggestion: { bbl, label, lat, lon, ...(bin ? { bin } : {}) },
            ...(unit ? { unit } : {}),
          }),
        });
        const data = (await res.json()) as ReportResponse;
        if (cancelled) return;
        if (!data.ok) { setState('error'); setError(data.error.message); return; }
        setReport(data.report);
        setState('idle');
      } catch {
        if (!cancelled) {
          setState('error');
          setError('Something went wrong building this report. Please try again.');
        }
      }
    })();
    return () => { cancelled = true; };
  }, [bbl, label, lat, lon, bin, unit]);

  const hasQuery = Boolean(bbl && label);

  return (
    <main className="mx-auto max-w-3xl px-5 py-10 md:py-14">
      {!hasQuery && (
        <div className="rise">
          <h1 className="font-display text-4xl md:text-5xl">Check an address</h1>
          <p className="mt-3 max-w-measure text-ink-soft">
            Type a New York City address and pick it from the list. We can only report on
            addresses the city can confirm.
          </p>
          <div className="mt-8">
            <SearchBox autoFocus />
          </div>
        </div>
      )}

      {hasQuery && (
        <>
          <CompactSearch label={label ?? ''} />

          <div aria-live="polite" aria-busy={state === 'loading'}>
            {state === 'loading' && <ReportSkeleton />}

            {state === 'error' && (
              <div
                role="alert"
                className="rounded-sm border border-signal bg-signal-soft p-5 text-sm text-ink"
              >
                {error}
              </div>
            )}

            {report && (
              <div className="space-y-4">
                <Verdict report={report} />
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
                  <Panel title="Getting around" summary={locationSummary(report)}>
                    <Location location={report.location} />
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
                  summary={`${report.violations.totalOnFile.toLocaleString()} on file, oldest to newest`}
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
            )}
          </div>
        </>
      )}
    </main>
  );
}

/* ---------------------------------------------------------------------------
   One-line summaries for each collapsed panel. These are what most readers
   will ever see of a section, so each has to carry the finding on its own.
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
