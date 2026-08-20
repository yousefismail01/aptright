'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { Report, ReportResponse } from '@aptscore/contracts';
import { ReportBody } from '../../../components/report/ReportBody';
import { ReportSkeleton } from '../../../components/report/ReportSkeleton';
import { CompactSearch } from '../../../components/CompactSearch';

export function BuildingView({ bbl }: { bbl: string }) {
  const unit = useSearchParams().get('unit') ?? '';
  const [report, setReport] = useState<Report | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    (async () => {
      try {
        const res = await fetch('/api/report', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ suggestion: { bbl }, ...(unit ? { unit } : {}) }),
        });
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
  }, [bbl, unit]);

  return (
    <main className="mx-auto max-w-3xl px-5 py-8 md:py-12">
      <CompactSearch label={report?.address.label ?? 'Change address'} />
      <div aria-live="polite" aria-busy={state === 'loading'}>
        {state === 'loading' && <ReportSkeleton />}
        {state === 'error' && (
          <div role="alert" className="rounded-sm border border-signal bg-signal-soft p-5 text-sm">
            {error}
          </div>
        )}
        {report && <ReportBody report={report} />}
      </div>
    </main>
  );
}
