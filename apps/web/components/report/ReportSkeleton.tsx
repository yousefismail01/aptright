/**
 * The record, still being pulled.
 *
 * Shaped like what is coming, so nothing jumps when it lands: the stamped top
 * edge, the verdict block, the favour/against split, then the section stack.
 * A cold database takes a moment and an empty box reads as broken.
 *
 * These breathe rather than shimmer. A highlight sweeping across a legal
 * document looks like decoration; a page that is quietly waiting looks like a
 * page that is quietly waiting.
 */
export function ReportSkeleton() {
  return (
    <div className="space-y-4">
      <section className="sheet sheet-divided sheet-tab" aria-hidden>
        <div className="p-6 md:p-7">
          <div className="flex items-start justify-between gap-5">
            <div className="min-w-0 flex-1 space-y-3">
              <div className="placeholder h-2.5 w-28" />
              <div className="placeholder placeholder-late h-7 w-4/5" />
            </div>
            <div className="placeholder h-9 w-14 shrink-0" />
          </div>
          <div className="mt-5 space-y-2">
            <div className="placeholder placeholder-slow h-3.5 w-full" />
            <div className="placeholder placeholder-slow placeholder-late h-3.5 w-3/5" />
          </div>
          <div className="placeholder mt-5 h-2.5 w-64" />
        </div>

        <div className="grid gap-px bg-rule md:grid-cols-2">
          {['In its favor', 'Against it'].map((side) => (
            <div key={side} className="bg-paper-raised p-5">
              <div className="placeholder h-2.5 w-20" />
              <div className="mt-3 space-y-2">
                <div className="placeholder placeholder-slow h-3 w-11/12" />
                <div className="placeholder placeholder-slow placeholder-late h-3 w-3/4" />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* The section stack, as one sheet. Widths vary because real summaries do;
          identical bars read as a template rather than a document. */}
      <div className="sheet sheet-divided" aria-hidden>
        {['w-40', 'w-32', 'w-28', 'w-36', 'w-44', 'w-24'].map((w, i) => (
          <div key={w} className="flex items-center gap-4 px-6 py-4">
            <div className="placeholder h-2 w-2 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className={`placeholder h-3.5 ${w}`} style={{ animationDelay: `${i * 90}ms` }} />
              <div
                className="placeholder placeholder-slow h-2.5 w-2/3"
                style={{ animationDelay: `${i * 90 + 60}ms` }}
              />
            </div>
          </div>
        ))}
      </div>

      <p className="eyebrow text-center" role="status">
        Reading the city&rsquo;s housing records
      </p>
    </div>
  );
}
