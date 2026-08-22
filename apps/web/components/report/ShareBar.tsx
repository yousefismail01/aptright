'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { Report } from '@aptscore/contracts';
import { encodeEntry } from '../../lib/compare-params';
import { Notice } from '../Notice';

/**
 * Renters look at eight or ten places and decide with someone else — a partner,
 * a roommate, a parent. A report that cannot leave the browser is a report that
 * does not get used at the moment the decision is actually made, which is why
 * the URL carries the whole query.
 */
export function ShareBar({ report }: { report: Report }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');

  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setState('copied');
      setTimeout(() => setState('idle'), 3000);
    } catch {
      // Permission can be refused, and on an insecure origin the API is absent
      // altogether. Saying so beats a button that silently does nothing.
      setState('failed');
      setTimeout(() => setState('idle'), 5000);
    }
  }

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
      <Link
        href={`/compare?b=${encodeURIComponent(encodeEntry({
          bbl: report.address.bbl,
          // Coordinates are looked up server side from the BBL now, so the
          // link does not need to carry them.
          lat: report.address.lat ?? 0,
          lon: report.address.lon ?? 0,
          label: report.address.label,
          ...(report.unit ? { unit: report.unit } : {}),
        }))}`}
        className="rounded-lg border border-rule px-3 py-2 text-center text-sm
                   transition-colors hover:border-ink"
      >
        Compare
      </Link>
      <button
        onClick={copy}
        className="rounded-lg border border-rule px-3 py-2 text-sm transition-colors
                   hover:border-ink"
      >
        {state === 'copied' ? 'Link copied' : 'Copy link'}
      </button>
      </div>
      {state === 'copied' && (
        <Notice tone="success">Link copied. It opens exactly this report.</Notice>
      )}
      {state === 'failed' && (
        <Notice tone="caution">
          Your browser blocked the clipboard. The link is in the address bar.
        </Notice>
      )}
    </div>
  );
}
