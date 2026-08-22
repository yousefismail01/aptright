import type { ViolationRecord } from '@aptscore/contracts';

/**
 * THE CORRECT-BY DATE, RENDERED.
 *
 * Every HPD violation carries a deadline the city set, not one we invented:
 * 21 days for Class C, 30 for B, 90 for A. Whether the landlord met it is the
 * most honest signal in this entire dataset, because the standard is the
 * Housing Maintenance Code's rather than ours. "109 open" is a number. "94 of
 * them are past the city's own deadline, by a median of 412 days" is a finding.
 *
 * The bar is deliberately not linear. A violation open since 2011 overruns its
 * 21-day window by five thousand days, and on a true scale the window itself
 * would be a sub-pixel sliver. So the allowed window always occupies the first
 * 40% of the track, and the overrun fills the rest on a log curve topping out
 * at ten years. The bar is for scanning; the exact figure is always printed
 * beside it, so nothing is hidden behind the compression.
 */

const DAY = 86_400_000;
const WINDOW_FRACTION = 0.4;
const CAP_DAYS = 1825;

export type DeadlineState = 'onTime' | 'late' | 'overdue' | 'running' | 'unknown';

export interface Deadline {
  state: DeadlineState;
  /** Days past the city's deadline. Null when there is no deadline on file. */
  daysOver: number | null;
}

function days(from: string, to: number): number | null {
  const t = Date.parse(from);
  return Number.isFinite(t) ? Math.floor((to - t) / DAY) : null;
}

export function deadlineOf(v: ViolationRecord, now = Date.now()): Deadline {
  if (!v.correctByDate) return { state: 'unknown', daysOver: null };
  const over = days(v.correctByDate, now);
  if (over === null) return { state: 'unknown', daysOver: null };

  if (v.outcome === 'closedOnTime') return { state: 'onTime', daysOver: 0 };
  if (v.outcome === 'closedLate') return { state: 'late', daysOver: Math.max(over, 1) };
  // Still open: either the clock has run out or it has not.
  return over > 0
    ? { state: 'overdue', daysOver: over }
    : { state: 'running', daysOver: 0 };
}

/** What a reader is owed at the top of the page, in one sentence's worth of numbers. */
export function summarizeDeadlines(violations: ViolationRecord[], now = Date.now()) {
  const overdue: number[] = [];
  let open = 0;
  let withDeadline = 0;
  for (const v of violations) {
    if (v.outcome !== 'open') continue;
    open += 1;
    const d = deadlineOf(v, now);
    if (d.state === 'unknown') continue;
    withDeadline += 1;
    if (d.state === 'overdue' && d.daysOver !== null) overdue.push(d.daysOver);
  }
  if (overdue.length === 0) return { open, withDeadline, overdue: 0, medianDays: null };
  overdue.sort((a, b) => a - b);
  const mid = Math.floor(overdue.length / 2);
  const medianDays = overdue.length % 2
    ? overdue[mid]
    : Math.round((overdue[mid - 1] + overdue[mid]) / 2);
  return { open, withDeadline, overdue: overdue.length, medianDays };
}

export function formatOverrun(d: number): string {
  if (d < 45) return `${d} day${d === 1 ? '' : 's'} over`;
  if (d < 730) return `${Math.round(d / 30.4)} months over`;
  return `${(d / 365).toFixed(d < 1825 ? 1 : 0)} years over`;
}

/**
 * The same figure for a table cell. The long form wrapped to two lines beside
 * the bar, which made every row taller and the column ragged; the full phrase
 * still reaches screen readers through the bar's aria-label.
 */
export function formatOverrunShort(d: number): string {
  if (d < 45) return `${d}d over`;
  if (d < 730) return `${Math.round(d / 30.4)}mo over`;
  return `${(d / 365).toFixed(d < 1825 ? 1 : 0)}y over`;
}

const TONE: Record<DeadlineState, { fill: string; label: string }> = {
  onTime:  { fill: 'bg-good',    label: 'Fixed inside the city deadline' },
  late:    { fill: 'bg-caution', label: 'Fixed, but after the deadline' },
  overdue: { fill: 'bg-signal',  label: 'Past the city deadline, still open' },
  running: { fill: 'bg-ink-mute', label: 'Inside the deadline, still open' },
  unknown: { fill: 'bg-ink-mute', label: 'No correction deadline on file' },
};

/**
 * One violation's clock. Track, a tick where the deadline falls, and whatever
 * ran past it.
 */
export function DeadlineBar({ violation, now }: { violation: ViolationRecord; now?: number }) {
  const { state, daysOver } = deadlineOf(violation, now);
  const tone = TONE[state];

  if (state === 'unknown') {
    return (
      <div className="flex items-center gap-2" title={tone.label}>
        <div className="h-1 w-16 rounded-sm bg-paper-well" />
        <span className="font-record text-[0.6875rem] text-ink-mute">no deadline</span>
      </div>
    );
  }

  // Inside the window the bar stops short of the tick; past it, the overrun
  // extends beyond on a log curve so a decade does not swamp three weeks.
  const overrun = daysOver && daysOver > 0
    ? Math.min(1, Math.log1p(daysOver) / Math.log1p(CAP_DAYS))
    : 0;
  const width = state === 'onTime'
    ? WINDOW_FRACTION * 0.72
    : WINDOW_FRACTION + overrun * (1 - WINDOW_FRACTION);

  return (
    <div className="flex items-center gap-2">
      <div
        className="relative h-1 w-16 shrink-0 rounded-sm bg-paper-well"
        role="img"
        aria-label={
          daysOver && daysOver > 0
            ? `${tone.label}, ${formatOverrun(daysOver)}`
            : tone.label
        }
        title={tone.label}
      >
        <div
          className={`absolute inset-y-0 left-0 rounded-sm ${tone.fill}`}
          style={{ width: `${Math.max(width, 0.06) * 100}%` }}
        />
        {/* The city's deadline. Everything to the right of this line is time
            the landlord was already out of. */}
        <div
          className="absolute inset-y-[-3px] w-0.5 rounded-sm bg-ink"
          style={{ left: `${WINDOW_FRACTION * 100}%` }}
        />
      </div>
      <span
        className={`whitespace-nowrap font-record text-[0.6875rem] ${
          state === 'overdue' ? 'text-signal'
            : state === 'late' ? 'text-caution'
              : state === 'onTime' ? 'text-good' : 'text-ink-faint'
        }`}
      >
        {daysOver && daysOver > 0 ? formatOverrunShort(daysOver)
          : state === 'onTime' ? 'on time' : 'in window'}
      </span>
    </div>
  );
}
