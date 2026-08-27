'use client';

import Link from 'next/link';
import type { Report } from '@aptright/contracts';
import { useState } from 'react';
import { useShortlist } from '../lib/shortlist';
import { Notice } from './Notice';

/** Adds this building to the list the reader is keeping in their browser. */
export function SaveButton({ report }: { report: Report }) {
  const { save, remove, has, list, ready } = useShortlist();
  const saved = has(report.address.bbl);
  const [note, setNote] = useState<'saved' | 'removed' | 'full' | null>(null);

  function announce(next: 'saved' | 'removed' | 'full') {
    setNote(next);
    setTimeout(() => setNote(null), 3000);
  }

  // Until the browser has read the list back, we do not know which label is
  // true. Showing the wrong one and correcting it a frame later is a flicker
  // that makes the whole control look unreliable.
  if (!ready) {
    return (
      <div className="space-y-1.5" aria-hidden>
        <div className="placeholder h-9 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <button
        type="button"
        onClick={() => {
          if (saved) { remove(report.address.bbl); announce('removed'); return; }
          // The list holds twelve. Silently dropping the thirteenth off the end
          // is the kind of thing people only notice a week later.
          const atCapacity = list.length >= 12;
          save({
            bbl: report.address.bbl,
            label: report.address.label.replace(/, USA$/, ''),
            score: report.score?.subScores.buildingCondition.value ?? null,
          });
          announce(atCapacity ? 'full' : 'saved');
        }}
        className={`w-full rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
          saved
            ? 'border-good bg-good-soft text-good'
            : 'border-ink bg-ink text-paper hover:bg-ink-soft'
        }`}
      >
        {saved ? 'Saved ✓' : 'Save this building'}
      </button>

      {list.length > 0 && (
        <Link
          href="/saved"
          className="block text-center text-xs text-ink-faint underline decoration-rule
                     underline-offset-4 hover:text-ink"
        >
          {list.length} saved
        </Link>
      )}
      {note === 'saved' && <Notice tone="success">Saved. Find it under Saved buildings.</Notice>}
      {note === 'removed' && <Notice tone="info">Removed from your saved buildings.</Notice>}
      {note === 'full' && (
        <Notice tone="caution">
          Saved. You can keep twelve, so the oldest one dropped off.
        </Notice>
      )}
    </div>
  );
}
