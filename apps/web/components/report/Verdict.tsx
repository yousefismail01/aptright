import type { Report } from '@aptscore/contracts';
import { buildVerdict } from '../../lib/verdict';

/* The stamp across the top of the file. One line of colour, the way a status
   stamp sits on a filed document rather than a banner across an app. */
const TONE = {
  good:    { tab: 'sheet-tab-good',    text: 'text-good',     label: 'Looks fine' },
  mixed:   { tab: 'sheet-tab-caution', text: 'text-caution',  label: 'Some concerns' },
  bad:     { tab: 'sheet-tab-signal',  text: 'text-signal',   label: 'Serious concerns' },
  unknown: { tab: '',                  text: 'text-ink-soft', label: 'Not enough on file' },
} as const;

/**
 * The answer, before any evidence.
 *
 * Reports used to open with a score and ten screens of cards, which asks the
 * reader to do the interpreting. This states the conclusion in a sentence, then
 * splits it into what is good, what is not, and what to ask at the viewing.
 * Everything below it becomes supporting detail for people who want it.
 */
export function Verdict({ report }: { report: Report }) {
  const v = buildVerdict(report);
  const tone = TONE[v.tone];
  const score = report.score?.subScores.buildingCondition.value ?? null;
  const m = report.metrics;
  const violationsAsOf = report.sources.find((x) => x.dataset === 'hpd_violations')?.dataAsOf;

  return (
    <section
      aria-labelledby="verdict-heading"
      className={`sheet sheet-divided sheet-tab ${tone.tab}`}
    >
      <div className="p-6 md:p-7">
        <div className="flex items-start justify-between gap-5">
          <div className="min-w-0">
            <p className="eyebrow">{tone.label}</p>
            <h1 id="verdict-heading" className="font-display mt-1.5 text-3xl leading-tight md:text-[2.5rem]">
              {v.headline}
            </h1>
          </div>
          {score !== null && (
            <div className="shrink-0 text-right">
              <div className={`font-record text-[1.75rem] font-medium leading-none ${tone.text}`}>
                {score}
              </div>
              <div className="eyebrow mt-1 !text-[0.6rem]">out of 100</div>
            </div>
          )}
        </div>

        <p className="mt-4 max-w-measure text-[1.05rem] leading-relaxed text-ink-soft">
          {v.detail}
        </p>

        <p className="mt-4 font-record text-xs text-ink-faint">
          {report.address.label.replace(/, USA$/, '')}
          {report.unit ? ` · apt ${report.unit}` : ''}
          {m?.unitCountEffective ? ` · ${m.unitCountEffective} apartments` : ''}
          {m?.yearBuilt ? ` · built ${m.yearBuilt}` : ''}
          {/* The date this record was true. It was only in a collapsed panel,
              which is the wrong place for the one caveat that applies to every
              figure above it. */}
          {violationsAsOf ? ` · records to ${violationsAsOf}` : ''}
        </p>
      </div>

      {(v.good.length > 0 || v.bad.length > 0) && (
        <div className="grid gap-px bg-rule md:grid-cols-2">
          <div className="bg-paper-raised p-5">
            <p className="eyebrow">In its favor</p>
            <ul className="mt-2.5 space-y-1.5 text-sm">
              {v.good.length > 0
                ? v.good.map((g) => (
                    <li key={g} className="flex gap-2 leading-relaxed">
                      <span aria-hidden className="text-good">+</span>
                      <span>{g}</span>
                    </li>
                  ))
                : <li className="text-ink-faint">Nothing notable in the record.</li>}
            </ul>
          </div>
          <div className="bg-paper-raised p-5">
            <p className="eyebrow">Against it</p>
            <ul className="mt-2.5 space-y-1.5 text-sm">
              {v.bad.length > 0
                ? v.bad.map((b) => (
                    <li key={b} className="flex gap-2 leading-relaxed">
                      <span aria-hidden className="text-signal">−</span>
                      <span>{b}</span>
                    </li>
                  ))
                : <li className="text-ink-faint">Nothing notable in the record.</li>}
            </ul>
          </div>
        </div>
      )}

    </section>
  );
}
