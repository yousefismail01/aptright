'use client';

import { useState } from 'react';
import type { AddressSuggestion, Report, ReportResponse } from '@aptscore/contracts';
import { AddressAutocomplete } from '../../components/AddressAutocomplete';
import { VerdictCard } from '../../components/VerdictCard';
import { RedFlags } from '../../components/RedFlags';
import { ScoreBar } from '../../components/ScoreBar';
import { ViolationsTable } from '../../components/ViolationsTable';
import { DataQuality } from '../../components/DataQuality';
import { Location } from '../../components/Location';
import { Sources } from '../../components/Sources';

export default function ReportPage() {
  const [selected, setSelected] = useState<AddressSuggestion | null>(null);
  const [unit, setUnit] = useState('');
  const [rent, setRent] = useState('');
  const [beds, setBeds] = useState('');
  const [showDetails, setShowDetails] = useState(false);
  const [report, setReport] = useState<Report | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setState('loading');
    setError('');
    setReport(null);
    try {
      const res = await fetch('/api/report', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          suggestion: selected,
          ...(unit.trim() ? { unit: unit.trim() } : {}),
          ...(rent.trim() ? { askingRent: Number(rent) } : {}),
          ...(beds.trim() ? { bedrooms: Number(beds) } : {}),
        }),
      });
      const data = (await res.json()) as ReportResponse;
      if (!data.ok) { setState('error'); setError(data.error.message); return; }
      setReport(data.report);
      setState('idle');
    } catch {
      setState('error');
      setError('Something went wrong generating this report. Please try again.');
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <header className="mb-8">
        <p className="text-sm font-semibold uppercase tracking-wide text-neutral-500">AptScore</p>
        <h1 className="mt-1 text-2xl font-semibold text-neutral-900">
          What do the city&rsquo;s records say about this building?
        </h1>
      </header>

      <form onSubmit={submit} className="rounded-xl border border-neutral-200 bg-white p-5">
        <AddressAutocomplete selected={selected} onSelect={setSelected} />

        {/* Optional detail is collapsed: a four-field form before any value is
            delivered kills conversion. Address alone produces a report. */}
        <div className="mt-4">
          <button
            type="button"
            onClick={() => setShowDetails((s) => !s)}
            aria-expanded={showDetails}
            className="text-sm text-neutral-600 underline underline-offset-2 hover:text-neutral-900"
          >
            {showDetails ? 'Hide optional details' : 'Add apartment, rent, or bedrooms (optional)'}
          </button>

          {showDetails && (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="text-sm">
                <span className="mb-1 block font-medium">Apartment</span>
                <input
                  value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="4A"
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2"
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium">Asking rent</span>
                <input
                  value={rent} onChange={(e) => setRent(e.target.value.replace(/\D/g, ''))}
                  inputMode="numeric" placeholder="3200"
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2"
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium">Bedrooms</span>
                <input
                  value={beds} onChange={(e) => setBeds(e.target.value.replace(/\D/g, ''))}
                  inputMode="numeric" placeholder="1"
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2"
                />
              </label>
            </div>
          )}
          {showDetails && (
            <p className="mt-2 text-xs text-neutral-500">
              Rent and bedrooms are not used yet — price comparison arrives in a later release.
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={!selected || state === 'loading'}
          className="mt-5 w-full rounded-lg bg-neutral-900 px-4 py-3 font-medium text-white
                     disabled:cursor-not-allowed disabled:bg-neutral-300"
        >
          {state === 'loading' ? 'Checking city records…' : 'Get the report'}
        </button>
      </form>

      <div aria-live="polite" className="mt-8 space-y-5">
        {state === 'loading' && (
          <div className="rounded-xl border border-neutral-200 bg-white p-6">
            <div className="h-5 w-2/3 animate-pulse rounded bg-neutral-200" />
            <div className="mt-3 h-3 w-1/2 animate-pulse rounded bg-neutral-100" />
            <div className="mt-6 h-2.5 w-full animate-pulse rounded-full bg-neutral-100" />
          </div>
        )}

        {state === 'error' && (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900">
            {error}
          </div>
        )}

        {report && (
          <>
            <VerdictCard report={report} />
            <RedFlags report={report} />
            {report.score && <ScoreBar score={report.score} />}
            {report.location && <Location location={report.location} />}
            <DataQuality notices={report.dataQuality} />
            {report.unit && (
              <ViolationsTable
                title={`Violations recorded for apartment ${report.unit}`}
                violations={report.violations.unit}
                emptyMessage={`No violations are recorded against apartment ${report.unit}.`}
              />
            )}
            <ViolationsTable
              title={report.unit ? 'Other violations in this building' : 'Violations in this building'}
              violations={report.violations.building}
              emptyMessage="No violations are recorded for this building in HPD data."
            />
            <Sources sources={report.sources} />
          </>
        )}
      </div>
    </main>
  );
}
