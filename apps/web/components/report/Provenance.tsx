'use client';

import { useState } from 'react';

/**
 * The caveats, folded away.
 *
 * Every card used to carry its own paragraph explaining how the figure was
 * derived and what it does not prove. All of it true and all of it worth
 * keeping, but printed at full weight it competed with the finding itself, and
 * a reader scanning four buildings read the same disclaimers four times.
 *
 * Behind a toggle they stay one click from anyone who wants them, which is the
 * right weighting: most readers want the number, and the ones who question it
 * are exactly the ones who will open this.
 */
export function Provenance({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-5 border-t border-rule-soft pt-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="eyebrow !text-note transition-colors hover:opacity-70"
      >
        How we know this {open ? '▴' : '▾'}
      </button>
      {open && (
        <p className="mt-3 border-l-2 border-note-soft pl-3 text-xs leading-relaxed text-ink-faint">
          {children}
        </p>
      )}
    </div>
  );
}
