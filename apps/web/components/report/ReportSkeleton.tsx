/**
 * Shaped like the report that is coming, so the page does not jump when it
 * lands. Reports take a moment on a cold database and an empty box reads as
 * broken.
 */
export function ReportSkeleton() {
  return (
    <div className="space-y-5" aria-hidden>
      <div className="rounded-sm border border-rule bg-paper-raised p-6 shadow-card">
        <div className="flex items-start justify-between gap-6">
          <div className="flex-1 space-y-3">
            <div className="h-5 w-3/4 animate-pulse rounded-sm bg-paper-sunk" />
            <div className="h-3 w-1/2 animate-pulse rounded-sm bg-paper-sunk" />
          </div>
          <div className="h-16 w-20 animate-pulse rounded-sm bg-paper-sunk" />
        </div>
        <div className="mt-6 h-4 w-full animate-pulse rounded-sm bg-paper-sunk" />
        <div className="mt-2 h-4 w-2/3 animate-pulse rounded-sm bg-paper-sunk" />
      </div>
      <div className="rounded-sm border border-rule bg-paper-raised p-6 shadow-card">
        <div className="h-3 w-40 animate-pulse rounded-sm bg-paper-sunk" />
        <div className="mt-4 h-2.5 w-full animate-pulse rounded-full bg-paper-sunk" />
      </div>
      <p className="eyebrow text-center">Reading the city&rsquo;s housing records…</p>
    </div>
  );
}
