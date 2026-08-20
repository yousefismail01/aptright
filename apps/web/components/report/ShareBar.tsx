'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { Report } from '@aptscore/contracts';
import { encodeEntry } from '../../lib/compare-params';

/**
 * Renters look at eight or ten places and decide with someone else — a partner,
 * a roommate, a parent. A report that cannot leave the browser is a report that
 * does not get used at the moment the decision is actually made, which is why
 * the URL carries the whole query.
 */
export function ShareBar({ report }: { report: Report }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard can be blocked; the URL is in the address bar regardless.
      setCopied(false);
    }
  }

  const shortLabel = report.address.label.replace(/, (New York|Bronx|Brooklyn|Queens|Staten Island).*$/i, '');

  return (
    <section className="rounded-sm border border-dashed border-rule p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium">Weighing up a few places?</p>
          <p className="mt-0.5 text-sm text-ink-faint">
            This link opens exactly what you are looking at.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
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
            className="rounded-sm border border-ink px-4 py-2 text-sm font-medium
                       transition-colors hover:bg-ink hover:text-paper"
          >
            Compare with another
          </Link>
          <button
            onClick={copy}
            className="rounded-sm border border-ink px-4 py-2 text-sm font-medium
                       transition-colors hover:bg-ink hover:text-paper"
          >
            {copied ? 'Copied ✓' : 'Copy link'}
          </button>
          <button
            onClick={() => window.print()}
            className="rounded-sm border border-rule px-4 py-2 text-sm text-ink-soft
                       transition-colors hover:border-ink hover:text-ink"
          >
            Print
          </button>
        </div>
      </div>
    </section>
  );
}
