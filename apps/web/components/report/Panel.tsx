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
 */
export function Panel({
  title, summary, tone = 'neutral', defaultOpen = false, children,
}: {
  title: string;
  summary: React.ReactNode;
  tone?: 'neutral' | 'good' | 'caution' | 'signal';
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  const dot = {
    neutral: 'bg-rule',
    good: 'bg-good',
    caution: 'bg-caution',
    signal: 'bg-signal',
  }[tone];

  return (
    <section className="overflow-hidden rounded-sm border border-rule bg-paper-raised shadow-card">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-4 px-6 py-4 text-left transition-colors hover:bg-paper-sunk/40"
      >
        <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />
        <span className="min-w-0 flex-1">
          <span className="font-display block text-lg leading-tight">{title}</span>
          <span className="mt-0.5 block text-sm text-ink-soft">{summary}</span>
        </span>
        <span
          aria-hidden
          className={`shrink-0 text-ink-faint transition-transform ${open ? 'rotate-180' : ''}`}
        >
          ▾
        </span>
      </button>
      {open && <div className="border-t border-rule">{children}</div>}
    </section>
  );
}
