'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { Report, ReportResponse } from '@aptscore/contracts';
import { SearchBox } from '../../components/SearchBox';
import { VerdictCard } from '../../components/report/VerdictCard';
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
          <div className="mb-8">
            <SearchBox />
          </div>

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
              <div className="space-y-5">
                <VerdictCard report={report} />
                <RedFlags report={report} />
                {report.score && (
                  <ScoreBar
                    score={report.score}
                    nta={report.metrics?.nta}
                    sampleSize={report.metrics?.ntaSampleSize}
                  />
                )}
                {report.rentStabilization && (
                  <RentStabilization stab={report.rentStabilization} />
                )}
                {report.landlord && <Landlord landlord={report.landlord} />}
                {report.location && <Location location={report.location} />}
                <DataQuality notices={report.dataQuality} />
                {report.unit && (
                  <ViolationsTable
                    title={`Recorded for apartment ${report.unit}`}
                    violations={report.violations.unit}
                    emptyMessage={`Nothing on file for apartment ${report.unit}. Violations filed for the building as a whole are below.`}
                  />
                )}
                <ViolationsTable
                  title={report.unit ? 'Elsewhere in the building' : 'Violation history'}
                  violations={report.violations.building}
                  emptyMessage="No violations on file for this building."
                  totalOnFile={report.violations.totalOnFile}
                />
                <Sources sources={report.sources} />
                <ShareBar report={report} />
              </div>
            )}
          </div>
        </>
      )}
    </main>
  );
}
