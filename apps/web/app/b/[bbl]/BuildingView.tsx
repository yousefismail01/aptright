'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { Report, ReportResponse } from '@aptright/contracts';
import { ReportBody } from '../../../components/report/ReportBody';
import { ReportSkeleton } from '../../../components/report/ReportSkeleton';
import { Notice } from '../../../components/Notice';

/**
 * The report was fetched entirely in the browser, which meant a crawler asking
 * for this URL got a title and a body of exactly zero characters. Every
 * building page in the product was blank to search, and an address typed into
 * Google is the most natural way anyone would ever arrive here.
 *
 * The building-level report is rendered on the server now and handed in as
 * `initialReport`. The client only fetches when the reader asks for a specific
 * apartment, which is a query string rather than the linkable URL.
 */
export function BuildingView({ bbl, initialReport }: {
  bbl: string;
  initialReport: Report | null;
}) {
  const unit = useSearchParams().get('unit') ?? '';
  const [report, setReport] = useState<Report | null>(initialReport);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>(
    initialReport ? 'ready' : 'loading',
  );
  const [error, setError] = useState('');

  useEffect(() => {
    // Nothing to do when the server already rendered exactly what was asked for.
    if (!unit && initialReport) { setReport(initialReport); setState('ready'); return; }
    let cancelled = false;
    setState('loading');
    (async () => {
      try {
        // GET, so the edge can cache it. A POST could not be, which meant
        // every apartment filter re-ran the whole report query batch.
        const qs = unit ? `?unit=${encodeURIComponent(unit)}` : '';
        const res = await fetch(`/api/report/${bbl}${qs}`);
        const data = (await res.json()) as ReportResponse;
        if (cancelled) return;
        if (!data.ok) { setState('error'); setError(data.error.message); return; }
        setReport(data.report);
        setState('ready');
      } catch {
        if (!cancelled) { setState('error'); setError('Something went wrong. Please try again.'); }
      }
    })();
    return () => { cancelled = true; };
  }, [bbl, unit, initialReport]);

  return (
    <>
      <p className="sr-only" role="status">
        {state === 'loading' ? 'Loading this building\u2019s report.'
          : state === 'error' ? 'The report could not be loaded.'
            : 'Report ready.'}
      </p>
      <div aria-busy={state === 'loading'}>
        {state === 'loading' && !report && <ReportSkeleton />}
        {state === 'error' && !report && (
          <Notice tone="error" title="We could not load this report">
            {error} You can also look this building up directly on HPD Online.
          </Notice>
        )}
        {report && <ReportBody report={report} />}
      </div>
    </>
  );
}
