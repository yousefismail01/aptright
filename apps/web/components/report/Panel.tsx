'use client';

import { useState } from 'react';

/**
 * A collapsed section with its headline visible.
 *
 * The report used to render ten expanded cards, about eight and a half thousand
 * pixels of them. Someone comparing several apartments had to scroll all of it
 * per building. Each section now shows a one-line summary and opens on demand,
 * so the page can be scanned in five lines and read in full when it matters.
 *
 * Anything alarming opens by default: a reader should never have to go looking
 * for the bad news.
 *
 * AN EMPTY SECTION STAYS, BUT STOPS OPENING. "No violations on file" is a fact
 * worth reading, so the header keeps its place rather than vanishing and
 * leaving a reader to wonder whether we looked. What it must not do is offer a
 * control: a chevron that opens onto nothing spends a click to say nothing, and
 * teaches people that the chevrons on this page are not worth pressing. So an
 * empty panel renders as text -- no button, no chevron, nothing focusable, and
 * nothing in the tab order.
 */
export function Panel({
  title, summary, tone = 'neutral', weight = 'primary', defaultOpen = false,
  empty = false, children,
}: {
  title: string;
  summary: React.ReactNode;
  /** There is nothing behind this header, so it does not open. */
  empty?: boolean;
  tone?: 'neutral' | 'good' | 'caution' | 'signal';
  /**
   * `appendix` is for the sections that qualify the record rather than report
   * it. They keep their place in the document and stop pretending to weigh the
   * same as the violation history.
   */
  weight?: 'primary' | 'appendix';
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const appendix = weight === 'appendix';

  const dot = {
    neutral: 'bg-rule',
    good: 'bg-good',
    caution: 'bg-caution',
    signal: 'bg-signal',
  }[tone];

  // The header is the same object either way; only its interactivity differs.
  const head = (
    <>
        {/* A dot that never changes colour says nothing, so the appendix has
            none and takes the indent instead. */}
        {appendix
          ? <span aria-hidden className="w-2 shrink-0" />
          : <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />}
        <span className="min-w-0 flex-1">
          <span className={`block leading-tight ${
            appendix ? 'text-sm font-medium text-ink-soft' : 'font-display text-lg'
          }`}>
            {title}
          </span>
          <span className={`mt-0.5 block text-ink-faint ${appendix ? 'text-xs' : 'text-sm text-ink-soft'}`}>
            {summary}
          </span>
        </span>
      {empty
        ? null
        : (
          <span
            aria-hidden
            className={`shrink-0 text-ink-faint transition-transform ${open ? 'rotate-180' : ''}`}
          >
            ▾
          </span>
        )}
    </>
  );

  return (
    <section className={appendix ? 'bg-paper-sunk' : 'bg-paper-raised'}>
      {empty ? (
        <div className={`flex w-full items-center gap-4 px-6 ${appendix ? 'py-3' : 'py-4'}`}>
          {head}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className={`flex w-full items-center gap-4 px-6 text-left transition-colors
                      hover:bg-paper-well ${appendix ? 'py-3' : 'py-4'}`}
        >
          {head}
        </button>
      )}
      {!empty && open && <div className="border-t border-rule-soft">{children}</div>}
    </section>
  );
}
