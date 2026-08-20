import type { ViolationRecord } from '@aptscore/contracts';
import { CATEGORY_LABEL, CLASS_LABEL } from '../lib/format';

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
    <section aria-labelledby={headingId} className="rounded-xl border border-neutral-200 bg-white">
      <div className="flex items-baseline justify-between gap-4 border-b border-neutral-200 px-5 py-4">
        <h2 id={headingId} className="text-sm font-semibold">{title}</h2>
        <span className="text-sm text-neutral-500">{violations.length.toLocaleString()}</span>
      </div>

      {violations.length === 0 ? (
        <p className="px-5 py-6 text-sm text-neutral-500">{emptyMessage}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-neutral-500">
              <tr>
                <th scope="col" className="px-5 py-2.5 font-medium">Issued</th>
                <th scope="col" className="px-5 py-2.5 font-medium">Class</th>
                <th scope="col" className="px-5 py-2.5 font-medium">Category</th>
                <th scope="col" className="px-5 py-2.5 font-medium">Apt</th>
                <th scope="col" className="px-5 py-2.5 font-medium">Status</th>
                <th scope="col" className="px-5 py-2.5 font-medium">Description</th>
                <th scope="col" className="px-5 py-2.5 font-medium">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {violations.slice(0, 200).map((v) => (
                <tr key={v.violationId} className="align-top">
                  <td className="whitespace-nowrap px-5 py-3 tabular-nums text-neutral-600">
                    {v.issuedDate || '—'}
                  </td>
                  <td className="px-5 py-3">
                    <span
                      title={CLASS_LABEL[v.violationClass]}
                      className={`inline-block rounded px-1.5 py-0.5 text-xs font-semibold ${
                        v.violationClass === 'C' ? 'bg-rose-100 text-rose-800'
                          : v.violationClass === 'B' ? 'bg-amber-100 text-amber-800'
                          : 'bg-neutral-100 text-neutral-700'
                      }`}
                    >
                      {v.violationClass}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-neutral-700">
                    {CATEGORY_LABEL[v.category] ?? v.category}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-neutral-600">
                    {v.apartment ?? <span className="text-neutral-400">building</span>}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3">
                    {/* HPD's own status text, verbatim. We report the record, not a verdict. */}
                    <span className={v.outcome === 'open' ? 'font-medium text-rose-700' : 'text-neutral-600'}>
                      {v.status || v.outcome}
                    </span>
                  </td>
                  <td className="max-w-md px-5 py-3 text-neutral-600">
                    <span className="line-clamp-3">{v.description}</span>
                  </td>
                  <td className="whitespace-nowrap px-5 py-3">
                    <a
                      href={v.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-neutral-900 underline underline-offset-2 hover:no-underline"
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
            <p className="border-t border-neutral-100 px-5 py-3 text-xs text-neutral-500">
              Showing the 200 most recent of {violations.length.toLocaleString()}.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
