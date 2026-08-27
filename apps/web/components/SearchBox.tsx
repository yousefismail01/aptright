'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { AddressSuggestion } from '@aptright/contracts';
import { AddressAutocomplete } from './AddressAutocomplete';
import { rememberSearch } from '../lib/searched';

/**
 * The search *is* the product, so it behaves the same wherever it appears and
 * always lands on a URL you can send to somebody. A renter looking at eight
 * apartments needs to text one to a roommate; a report that only exists in
 * local state cannot be shared, bookmarked, or compared.
 */
export function SearchBox({
  size = 'default',
  autoFocus = false,
  initialQuery = '',
}: {
  size?: 'default' | 'hero';
  autoFocus?: boolean;
  /** What to show in the box before anybody types. */
  initialQuery?: string;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<AddressSuggestion | null>(null);
  const [unit, setUnit] = useState('');
  const [showUnit, setShowUnit] = useState(false);
  const [going, setGoing] = useState(false);

  function go(s: AddressSuggestion | null, withUnit = unit) {
    if (!s) return;
    setGoing(true);
    // The URL carries only the BBL, so this is the last moment the address the
    // reader typed still exists. See lib/searched.ts.
    rememberSearch(s.bbl, s.label);
    // The BBL is the whole address. Everything else lives in our own records,
    // which keeps the link short enough to paste into a message and lets the
    // page generate its own preview card.
    const qs = withUnit.trim() ? `?unit=${encodeURIComponent(withUnit.trim())}` : '';
    router.push(`/b/${s.bbl}${qs}`);
  }

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); go(selected); }}
      className={size === 'hero' ? 'w-full' : 'w-full'}
    >
      <AddressAutocomplete
        selected={selected}
        size={size}
        autoFocus={autoFocus}
        initialQuery={initialQuery}
        onSelect={(s) => {
          setSelected(s);
          // Selecting an address is the intent; do not make people press a
          // second button to get the thing they came for.
          if (s && !showUnit) go(s);
        }}
      />

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          onClick={() => setShowUnit((v) => !v)}
          aria-expanded={showUnit}
          className="text-sm text-ink-soft underline decoration-rule underline-offset-4
                     transition-colors hover:text-ink"
        >
          {showUnit ? 'Just the building' : 'Know the apartment number?'}
        </button>

        {showUnit && (
          <div className="flex items-center gap-2">
            <label htmlFor="unit" className="sr-only">Apartment number</label>
            <input
              id="unit"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="4A"
              className="w-24 rounded-sm border border-rule bg-paper-well px-3 py-1.5 text-sm
                         font-record transition-colors placeholder:text-ink-mute
                         hover:border-rule-strong focus:border-ink focus:outline-none"
            />
            <button
              type="submit"
              disabled={!selected || going}
              className="rounded-sm bg-ink px-4 py-1.5 text-sm font-medium text-paper
                         transition-colors hover:bg-ink-soft active:bg-ink
                         disabled:cursor-not-allowed disabled:bg-rule disabled:text-ink-mute
                         disabled:hover:bg-rule"
            >
              {going ? 'Checking…' : 'Get report'}
            </button>
          </div>
        )}
      </div>
    </form>
  );
}
