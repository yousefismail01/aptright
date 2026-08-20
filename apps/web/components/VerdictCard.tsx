import type { Report } from '@aptscore/contracts';
import { scoreColor, verdictSentence } from '../lib/format';

const CONFIDENCE_COPY: Record<string, string> = {
  high: 'Based on a substantial record',
  medium: 'Based on a thin record',
  low: 'Limited data for this building',
  none: 'Not enough data to score',
};

export function VerdictCard({ report }: { report: Report }) {
  const value = report.score?.subScores.buildingCondition.value ?? null;
  const confidence = report.score?.confidence ?? 'none';

  return (
    <section aria-labelledby="verdict-heading" className="rounded-xl border border-neutral-200 bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div className="min-w-0">
          <h1 id="verdict-heading" className="text-lg font-semibold text-neutral-900">
            {report.address.label}
          </h1>
          <p className="mt-0.5 text-sm text-neutral-500">
            {report.unit ? `Apartment ${report.unit} · ` : ''}BBL {report.address.bbl}
            {report.metrics?.unitCountRes ? ` · ${report.metrics.unitCountRes} residential units` : ''}
            {report.metrics?.yearBuilt ? ` · built ${report.metrics.yearBuilt}` : ''}
          </p>
        </div>
        <div className="text-right">
          <div className={`text-5xl font-semibold tabular-nums ${value === null ? 'text-neutral-400' : scoreColor(value)}`}>
            {value === null ? '—' : value}
          </div>
          <div className="text-xs text-neutral-500">
            {value === null ? 'not scored' : 'building condition'}
          </div>
        </div>
      </div>

      <p className="mt-4 text-[15px] leading-relaxed text-neutral-800">{verdictSentence(report)}</p>

      <div className="mt-4 flex flex-wrap gap-2 text-xs">
        <span className="rounded-full border border-neutral-300 px-2.5 py-1 text-neutral-600">
          {CONFIDENCE_COPY[confidence]}
        </span>
        {report.metrics?.cureRate !== null && report.metrics?.cureRate !== undefined && (
          <span className="rounded-full border border-neutral-300 px-2.5 py-1 text-neutral-600">
            {Math.round(report.metrics.cureRate * 100)}% of violations corrected by their deadline
            {' '}({report.metrics.cureRateN.toLocaleString()} assessed)
          </span>
        )}
        {report.metrics?.headOfficerName && (
          <span className="rounded-full border border-neutral-300 px-2.5 py-1 text-neutral-600">
            HPD head officer on file: {report.metrics.headOfficerName}
          </span>
        )}
      </div>
    </section>
  );
}
