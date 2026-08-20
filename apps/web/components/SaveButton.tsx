'use client';

import Link from 'next/link';
import type { Report } from '@aptscore/contracts';
import { useShortlist } from '../lib/shortlist';

/** Adds this building to the list the reader is keeping in their browser. */
export function SaveButton({ report }: { report: Report }) {
  const { save, remove, has, list } = useShortlist();
  const saved = has(report.address.bbl);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-dashed border-rule px-4 py-3">
      <button
        type="button"
        onClick={() =>
          saved
            ? remove(report.address.bbl)
            : save({
                bbl: report.address.bbl,
                label: report.address.label.replace(/, USA$/, ''),
                score: report.score?.subScores.buildingCondition.value ?? null,
              })
        }
        className={`rounded-sm border px-4 py-1.5 text-sm font-medium transition-colors ${
          saved
            ? 'border-good bg-good-soft text-good'
            : 'border-ink hover:bg-ink hover:text-paper'
        }`}
      >
        {saved ? 'Saved ✓' : 'Save this building'}
      </button>

      {list.length > 0 && (
        <Link
          href="/saved"
          className="text-sm text-ink-soft underline decoration-rule underline-offset-4 hover:text-ink"
        >
          {list.length} saved
        </Link>
      )}
    </div>
  );
}
