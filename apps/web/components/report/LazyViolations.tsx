'use client';

import { useEffect, useState } from 'react';
import type { Report, ViolationRecord } from '@aptscore/contracts';
import { Notice } from '../Notice';
import { ViolationsTable } from './ViolationsTable';

/**
 * Fetches the violation list the first time somebody asks to see it.
 *
 * The list was 97% of every report page: 357KB of a 367KB payload, for records
 * inside a panel that is collapsed by default and that most readers never open.
 * The visible markup was 17KB. Every summary above this now comes from
 * server-side aggregates, so the rows themselves can wait until they are wanted.
 *
 * If the report already carries them, which happens on the compare page and on
 * any client-side navigation, they are used directly and no request is made.
 */
export function LazyViolations({
  report, which, title, emptyMessage,
}: {
  report: Report;
  which: 'unit' | 'building';
  title: string;
  emptyMessage: string;
}) {
  const seeded = report.violations[which];
  const [rows, setRows] = useState<ViolationRecord[] | null>(
    seeded.length > 0 ? seeded : null,
  );
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');

  useEffect(() => {
    if (rows !== null) return;
    let cancelled = false;
    setState('loading');
    (async () => {
      try {
        // A GET keyed by path, so the edge can cache it and the second reader
        // of a building costs no database work at all.
        const qs = report.unit ? `?unit=${encodeURIComponent(report.unit)}` : '';
        const res = await fetch(`/api/violations/${report.address.bbl}${qs}`);
        const data = (await res.json()) as
          { ok: boolean; violations?: Report['violations'] };
        if (cancelled) return;
        if (!data.ok || !data.violations) { setState('error'); return; }
        setRows(data.violations[which]);
        setState('idle');
      } catch {
        if (!cancelled) setState('error');
      }
    })();
    return () => { cancelled = true; };
  }, [report.address.bbl, report.unit, which, rows]);

  if (state === 'error') {
    return (
      <div className="p-4">
        <Notice tone="error" title="We could not load the violation list">
          The records are still on HPD Online, and every figure above is unaffected.
        </Notice>
      </div>
    );
  }

  if (rows === null) {
    // Shaped like the table that is coming, so nothing jumps when it lands.
    return (
      <div className="p-4" aria-busy>
        <p className="sr-only" role="status">Loading the violation list.</p>
        <div className="placeholder h-8 w-full" />
        <div className="mt-3 space-y-3">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex gap-3">
              <div className="placeholder h-4 w-6 shrink-0" style={{ animationDelay: `${i * 80}ms` }} />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="placeholder h-3.5" style={{ width: `${60 - i * 6}%` }} />
                <div className="placeholder placeholder-slow h-2.5 w-11/12" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <ViolationsTable
      title={title}
      violations={rows}
      emptyMessage={emptyMessage}
      {...(which === 'building'
        ? {
          totalOnFile: report.violations.totalOnFile,
          dismissed: report.metrics?.dismissedViolations ?? null,
        }
        : {})}
    />
  );
}
