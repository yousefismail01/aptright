'use client';

import { useState } from 'react';
import { SearchBox } from './SearchBox';

/**
 * A one line stand-in for the search box once a report is on screen.
 *
 * The full search owned the entire first screen on a phone, pushing the verdict
 * below the fold, so the answer a reader came for was the one thing they could
 * not see. After a search the box has done its job; what people want next is
 * either to read the report or to look up somewhere else, and only the second
 * of those needs an input.
 *
 * OPENING IT KEEPS THE ADDRESS. Somebody checking the building next door, or
 * fixing a typo in the apartment they meant, was handed an empty box and made
 * to type the whole street again. The box opens holding what is on screen, and
 * selects it, so the next keystroke replaces it and nothing has been lost.
 */
export function CompactSearch({ label }: { label: string }) {
  const [open, setOpen] = useState(false);

  if (open) {
    return (
      <div className="mb-6">
        <SearchBox autoFocus initialQuery={label.replace(/, USA$/, '')} />
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="mt-1 py-2 text-sm text-ink-faint underline underline-offset-4 hover:text-ink"
        >
          Cancel
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      className="mb-5 flex w-full items-center gap-3 rounded-sm border border-rule bg-paper-well
                 px-4 py-3 text-left transition-colors hover:border-rule-strong
                 active:bg-paper-sunk"
    >
      <span aria-hidden className="text-ink-faint">⌕</span>
      <span className="min-w-0 flex-1 truncate text-sm">
        {label.replace(/, USA$/, '')}
      </span>
      <span className="shrink-0 text-xs text-ink-faint">Change</span>
    </button>
  );
}
