import type { ViolationRecord } from '@aptscore/contracts';
import { CATEGORY_LABEL, CLASS_LABEL } from '../../lib/format';

/**
 * Every row links to its source record. This is the trust proposition: a
 * scored report nobody can verify is worth nothing, and a negative claim about
 * a named building had better be checkable.
 */
export function ViolationsTable({
  violations, title, emptyMessage,
}: { violations: ViolationRecord[]; title: string; emptyMessage: string }) {
  const headingId = `vt-${title.replace(/\W+/g, '-').toLowerCase()}`;

  return (
    <section aria-labelledby={headingId} className="overflow-hidden rounded-sm border border-rule bg-paper-raised shadow-card">
      <div className="flex items-baseline justify-between gap-4 border-b border-rule px-6 py-4">
        <h2 id={headingId} className="font-display text-xl">{title}</h2>
        <span className="font-mono text-sm text-ink-faint">{violations.length.toLocaleString()}</span>
      </div>

      {violations.length === 0 ? (
        <p className="px-6 py-6 text-sm text-ink-soft">{emptyMessage}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-rule text-left">
              <tr>
                <th scope="col" className="eyebrow px-6 py-2.5">Issued</th>
                <th scope="col" className="eyebrow px-6 py-2.5">Class</th>
                <th scope="col" className="eyebrow px-6 py-2.5">Category</th>
                <th scope="col" className="eyebrow px-6 py-2.5">Apt</th>
                <th scope="col" className="eyebrow px-6 py-2.5">Status</th>
                <th scope="col" className="eyebrow px-6 py-2.5">Description</th>
                <th scope="col" className="eyebrow px-6 py-2.5">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {violations.slice(0, 200).map((v) => (
                <tr key={v.violationId} className="align-top">
                  <td className="whitespace-nowrap px-6 py-3 font-mono text-xs text-ink-soft">
                    {v.issuedDate || '—'}
                  </td>
                  <td className="px-6 py-3">
                    <span
                      title={CLASS_LABEL[v.violationClass]}
                      className={`inline-block rounded px-1.5 py-0.5 text-xs font-semibold ${
                        v.violationClass === 'C' ? 'bg-signal-soft text-signal'
                          : v.violationClass === 'B' ? 'bg-caution-soft text-caution'
                          : 'bg-paper-sunk text-ink-soft'
                      }`}
                    >
                      {v.violationClass}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-6 py-3">
                    {CATEGORY_LABEL[v.category] ?? v.category}
                  </td>
                  <td className="whitespace-nowrap px-6 py-3 font-mono text-xs text-ink-soft">
                    {v.apartment ?? <span className="text-ink-faint">building</span>}
                  </td>
                  <td className="whitespace-nowrap px-6 py-3">
                    {/* HPD's own status text, verbatim. We report the record, not a verdict. */}
                    <span className={v.outcome === 'open' ? 'font-medium text-signal' : 'text-ink-soft'}>
                      {v.status || v.outcome}
                    </span>
                  </td>
                  <td className="max-w-md px-6 py-3 text-ink-soft">
                    <span className="line-clamp-3">{v.description}</span>
                  </td>
                  <td className="whitespace-nowrap px-6 py-3">
                    <a
                      href={v.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="underline decoration-rule underline-offset-4 hover:decoration-ink"
                    >
                      HPD
                      <span className="sr-only"> record for violation {v.violationId}</span>
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {violations.length > 200 && (
            <p className="border-t border-rule px-6 py-3 text-xs text-ink-faint">
              Showing the 200 most recent of {violations.length.toLocaleString()}.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
