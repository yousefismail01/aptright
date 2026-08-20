import type { Report } from '@aptscore/contracts';
import { verdictSentence } from '../../lib/format';

const CONFIDENCE_COPY: Record<string, string> = {
  high: 'Substantial record',
  medium: 'Thin record',
  low: 'Limited data',
  none: 'Not enough to score',
};

function toneOf(v: number) {
  if (v >= 80) return { text: 'text-good', ring: 'border-good' };
  if (v >= 55) return { text: 'text-caution', ring: 'border-caution' };
  return { text: 'text-signal', ring: 'border-signal' };
}

export function VerdictCard({ report }: { report: Report }) {
  const value = report.score?.subScores.buildingCondition.value ?? null;
  const confidence = report.score?.confidence ?? 'none';
  // A refusal to score must still be legible. The first version rendered it in
  // hairline grey on cream, which read as a rendering glitch rather than as the
  // deliberate statement it is.
  const tone = value === null
    ? { text: 'text-ink-soft', ring: 'border-ink-soft' }
    : toneOf(value);
  const m = report.metrics;

  const facts = [
    m?.unitCountEffective ? `${m.unitCountEffective} apartments` : null,
    m?.yearBuilt ? `built ${m.yearBuilt}` : null,
    m?.numFloors ? `${Math.round(m.numFloors)} floors` : null,
  ].filter(Boolean);

  return (
    <section
      aria-labelledby="verdict-heading"
      className="perf-top rounded-sm border border-rule bg-paper-raised p-6 shadow-card md:p-7"
    >
      <p className="eyebrow">Building report</p>

      {/* Stacked on phones: side-by-side, a long address and the stamp collide. */}
      <div className="mt-2 flex flex-col items-start gap-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="min-w-0 flex-1">
          <h1 id="verdict-heading" className="font-display text-2xl leading-tight md:text-[2rem]">
            {report.address.label.replace(/, USA$/, '')}
          </h1>
          <p className="mt-2 font-mono text-xs text-ink-faint">
            BBL {report.address.bbl}
            {report.unit && ` · apt ${report.unit}`}
            {facts.length > 0 && ` · ${facts.join(' · ')}`}
          </p>
        </div>

        {/* The score reads as a stamped verdict rather than a dashboard metric. */}
        <div
          className={`stamp order-first shrink-0 self-end border-[3px] ${tone.ring}
                      px-5 py-2 text-center sm:order-none sm:self-auto`}
          style={{ transform: 'rotate(-2.5deg)' }}
        >
          <div className={`font-display leading-none ${tone.text} ${value === null ? 'text-3xl' : 'text-5xl'}`}>
            {value === null ? 'n/a' : value}
          </div>
          <div className="eyebrow mt-1 !text-[0.6rem] !text-ink-soft">
            {value === null ? 'not scored' : 'condition'}
          </div>
        </div>
      </div>

      <p className="mt-5 max-w-measure text-[1.05rem] leading-relaxed">{verdictSentence(report)}</p>

      <div className="mt-5 flex flex-wrap gap-2 text-xs">
        <span className="rounded-full border border-rule px-3 py-1 text-ink-soft">
          {CONFIDENCE_COPY[confidence]}
        </span>
        {m?.cureRate !== null && m?.cureRate !== undefined && (
          <span
            className={`rounded-full border px-3 py-1 ${
              m.cureRate >= 0.6
                ? 'border-good bg-good-soft text-good'
                : m.cureRate >= 0.3
                  ? 'border-caution bg-caution-soft text-caution'
                  : 'border-signal bg-signal-soft text-signal'
            }`}
          >
            Fixes {Math.round(m.cureRate * 100)}% on time
            <span className="opacity-70"> · {m.cureRateN.toLocaleString()} assessed</span>
          </span>
        )}
        {m?.nta && (
          <span className="rounded-full border border-rule px-3 py-1 text-ink-soft">{m.nta}</span>
        )}
      </div>

      {m?.headOfficerName && (
        <p className="mt-4 border-t border-rule pt-4 text-sm text-ink-soft">
          Owner on file with HPD:{' '}
          <span className="font-medium text-ink">{m.headOfficerName}</span>
          {m.managingAgentName && m.managingAgentName !== m.headOfficerName && (
            <> · managing agent <span className="font-medium text-ink">{m.managingAgentName}</span></>
          )}
        </p>
      )}
    </section>
  );
}
