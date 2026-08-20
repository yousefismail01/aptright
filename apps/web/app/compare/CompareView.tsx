'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { AddressSuggestion, Report, ReportResponse } from '@aptscore/contracts';
import { AddressAutocomplete } from '../../components/AddressAutocomplete';
import {
  MAX_COMPARE, decodeEntry, entriesToHref, suggestionToEntry, type CompareEntry,
} from '../../lib/compare-params';
import { CompareTable } from '../../components/compare/CompareTable';

export function CompareView() {
  const params = useSearchParams();
  const router = useRouter();

  const entries = useMemo(() => {
    const out: CompareEntry[] = [];
    for (const raw of params.getAll('b')) {
      const e = decodeEntry(raw);
      // Ignore duplicates rather than rendering the same building twice.
      if (e && !out.some((x) => x.bbl === e.bbl && x.unit === e.unit)) out.push(e);
    }
    return out.slice(0, MAX_COMPARE);
  }, [params]);

  const [reports, setReports] = useState<Record<string, Report | null>>({});
  const [loading, setLoading] = useState(false);

  const key = entries.map((e) => `${e.bbl}:${e.unit ?? ''}`).join('|');

  useEffect(() => {
    if (entries.length === 0) return;
    let cancelled = false;
    setLoading(true);
    (async () => {
      const results = await Promise.all(
        entries.map(async (e) => {
          try {
            const res = await fetch('/api/report', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                suggestion: { bbl: e.bbl, label: e.label, lat: e.lat, lon: e.lon },
                ...(e.unit ? { unit: e.unit } : {}),
              }),
            });
            const data = (await res.json()) as ReportResponse;
            return [e.bbl, data.ok ? data.report : null] as const;
          } catch {
            return [e.bbl, null] as const;
          }
        }),
      );
      if (cancelled) return;
      setReports(Object.fromEntries(results));
      setLoading(false);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  function add(s: AddressSuggestion | null) {
    if (!s) return;
    if (entries.some((e) => e.bbl === s.bbl)) return;
    router.push(entriesToHref([...entries, suggestionToEntry(s)]));
  }

  function remove(bbl: string) {
    router.push(entriesToHref(entries.filter((e) => e.bbl !== bbl)));
  }

  return (
    <main className="mx-auto max-w-5xl px-5 py-10 md:py-14">
      <p className="eyebrow rise">Side by side</p>
      <h1 className="font-display mt-3 text-4xl leading-tight rise md:text-5xl"
          style={{ animationDelay: '40ms' }}>
        Compare the buildings you&rsquo;re actually choosing between
      </h1>
      <p className="mt-4 max-w-measure leading-relaxed text-ink-soft rise"
         style={{ animationDelay: '80ms' }}>
        Nobody rents the first place they see. Put up to {MAX_COMPARE} addresses next to each other
        and the differences stop being abstract.
      </p>

      {entries.length < MAX_COMPARE && (
        <div className="mt-8 max-w-xl">
          <AddressAutocomplete selected={null} onSelect={add} />
        </div>
      )}

      {entries.length === 0 ? (
        <p className="mt-10 rounded-sm border border-dashed border-rule p-6 text-sm text-ink-soft">
          Add an address above to start. You can also reach this page from any report — every
          comparison is a link you can send to whoever you&rsquo;re deciding with.
        </p>
      ) : (
        <div className="mt-10">
          <CompareTable
            entries={entries}
            reports={reports}
            loading={loading}
            onRemove={remove}
          />
          <p className="mt-6 text-sm text-ink-faint">
            Looking for one in detail?{' '}
            {entries.map((e, i) => (
              <span key={e.bbl}>
                {i > 0 && ' · '}
                <Link
                  href={`/report?bbl=${e.bbl}&label=${encodeURIComponent(e.label)}&lat=${e.lat}&lon=${e.lon}`}
                  className="underline decoration-rule underline-offset-4 hover:text-ink"
                >
                  {e.label.replace(/,.*$/, '')}
                </Link>
              </span>
            ))}
          </p>
        </div>
      )}
    </main>
  );
}
