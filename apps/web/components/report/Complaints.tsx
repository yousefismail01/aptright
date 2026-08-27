import type { Report } from '@aptright/contracts';
import { Provenance } from './Provenance';

/**
 * WHAT TENANTS REPORTED, AGAINST WHAT AN INSPECTOR CONFIRMED.
 *
 * A violation means someone from HPD came out and wrote it down. A complaint
 * means a tenant picked up the phone. Counting only violations quietly credits
 * a landlord for every call that never produced an inspection, and there are a
 * great many of those.
 *
 * The ratio is the finding. A building with two hundred complaints and nine
 * violations is not a well kept building; it is a building where either nobody
 * came out or the condition was patched before anyone did. We say that as a
 * ratio and leave the reader to draw the conclusion, because the records cannot
 * distinguish between those two explanations and neither can we.
 *
 * Evictions sit in the same panel because they answer the other half of the
 * question. Every other figure on a report describes how an owner treats a
 * building. This one describes how they treat the people in it.
 */
export function Complaints({ report }: { report: Report }) {
  const m = report.metrics;
  if (!m) return null;

  const complaints = m.complaints3yr;
  const evictions = m.evictionsTotal;
  if (complaints === null && evictions === null) return null;

  const violations = m.totalViolations3yr;
  const units = m.unitCountEffective;

  // Only worth stating when both sides of it are real. A ratio built on three
  // complaints is noise.
  const ratio = complaints !== null && complaints >= 10 && violations > 0
    ? complaints / violations
    : null;

  return (
    <section aria-labelledby="complaints-heading" className="p-6">
      <h2 id="complaints-heading" className="font-display text-xl">
        Complaints and evictions
      </h2>

      <dl className="mt-4 grid gap-px bg-rule sm:grid-cols-3">
        <Figure
          label="Complaints, 3 years"
          value={complaints === null ? 'not loaded' : complaints.toLocaleString()}
          sub={units && complaints !== null
            ? `${(complaints / units / 3).toFixed(1)} per apartment a year`
            : undefined}
        />
        <Figure
          label="Called an emergency"
          value={m.complaintsEmergency3yr === null
            ? 'not loaded'
            : m.complaintsEmergency3yr.toLocaleString()}
          sub="HPD's own classification"
          tone={m.complaintsEmergency3yr && m.complaintsEmergency3yr > 0 ? 'caution' : undefined}
        />
        <Figure
          label="Evictions on record"
          value={evictions === null ? 'not loaded' : evictions.toLocaleString()}
          sub={m.lastEvictionDate ? `most recent ${m.lastEvictionDate}` : 'since 2017'}
          tone={evictions && evictions > 0 ? 'signal' : 'good'}
        />
      </dl>

      {ratio !== null && (
        <p className="mt-4 text-[1.05rem] leading-snug">
          Tenants here called{' '}
          <strong className="font-record">{ratio.toFixed(1)}&times;</strong>{' '}
          as often as the city wrote a violation.{' '}
          <span className="text-ink-soft">
            {ratio >= 8
              ? 'A gap that wide usually means inspectors were not finding what callers were reporting, or were not coming out at all.'
              : ratio >= 3
                ? 'Some gap is normal. Not every call becomes a violation, and many are resolved before an inspector arrives.'
                : 'Most calls here turned into a written violation, which means inspections were following the complaints.'}
          </span>
        </p>
      )}

      {m.complaintsOpen !== null && m.complaintsOpen > 0 && (
        <p className="mt-3 text-sm text-ink-soft">
          <span className="font-record text-caution">{m.complaintsOpen}</span>{' '}
          {m.complaintsOpen === 1 ? 'complaint is' : 'complaints are'} still open with HPD.
        </p>
      )}

      <Provenance>
        Complaints come from HPD&rsquo;s Housing Maintenance Code Complaints dataset and cover the
        last three years, counted per complaint rather than per reported problem, since one call
        often lists several. Evictions are residential evictions actually carried out by a city
        marshal since 2017, from the Department of Investigation&rsquo;s dataset. Neither is a
        finding against anyone: a complaint is an allegation, and an eviction can follow from
        non-payment, from a lease dispute, or from a case the tenant never contested.
      </Provenance>
    </section>
  );
}

function Figure({ label, value, sub, tone }: {
  label: string;
  value: string;
  sub?: string;
  tone?: 'signal' | 'caution' | 'good';
}) {
  const color = tone === 'signal' ? 'text-signal'
    : tone === 'caution' ? 'text-caution'
      : tone === 'good' ? 'text-good' : 'text-ink';
  return (
    <div className="bg-paper-raised py-3 pr-4 sm:px-4 sm:first:pl-0">
      <dt className="eyebrow">{label}</dt>
      <dd className={`font-record mt-1 text-2xl ${color}`}>{value}</dd>
      {sub && <dd className="mt-0.5 text-xs text-ink-faint">{sub}</dd>}
    </div>
  );
}
