'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { AddressSuggestion } from '@aptscore/contracts';

const DEBOUNCE_MS = 250;
const MIN_QUERY = 3;

interface Props {
  onSelect: (s: AddressSuggestion | null) => void;
  selected: AddressSuggestion | null;
}

/**
 * ARIA 1.2 combobox over NYC GeoSearch.
 *
 * The user MUST pick from the list -- there is no free-text submit path. Every
 * suggestion carries a real BBL from the city's address database, which is what
 * makes "we are reporting on the building you meant" a guarantee rather than a
 * hope. This is the product's single most important correctness property.
 */
export function AddressAutocomplete({ onSelect, selected }: Props) {
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<AddressSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  // True when the city's address service was down and we answered from cache.
  const [stale, setStale] = useState(false);
  const listboxId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  // Guards against a slow early request overwriting a fast later one.
  const requestSeq = useRef(0);

  useEffect(() => {
    if (selected && query === selected.label) return;
    if (query.trim().length < MIN_QUERY) {
      setItems([]); setOpen(false); setStatus('idle');
      return;
    }
    const seq = ++requestSeq.current;
    const timer = setTimeout(async () => {
      setStatus('loading');
      try {
        const res = await fetch(`/api/address/autocomplete?q=${encodeURIComponent(query)}`);
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as {
          suggestions: AddressSuggestion[];
          stale?: boolean;
        };
        if (seq !== requestSeq.current) return; // a newer keystroke already won
        setItems(data.suggestions);
        setStale(Boolean(data.stale));
        setOpen(true);
        setActive(data.suggestions.length > 0 ? 0 : -1);
        setStatus('idle');
      } catch {
        if (seq !== requestSeq.current) return;
        setItems([]); setStatus('error'); setOpen(true);
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, selected]);

  function choose(s: AddressSuggestion) {
    onSelect(s);
    setQuery(s.label);
    setOpen(false);
    setActive(-1);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open || items.length === 0) return;
      const delta = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (i + delta + items.length) % items.length);
    } else if (e.key === 'Enter') {
      if (open && active >= 0 && items[active]) {
        e.preventDefault();
        choose(items[active]);
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
      setActive(-1);
    }
  }

  return (
    <div className="relative">
      <label htmlFor={`${listboxId}-input`} className="block text-sm font-medium mb-1.5">
        NYC address
      </label>
      <input
        id={`${listboxId}-input`}
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listboxId}-opt-${active}` : undefined}
        autoComplete="off"
        spellCheck={false}
        placeholder="Start typing, e.g. 150 Nassau St"
        className="w-full rounded-lg border border-neutral-300 bg-white px-4 py-3 text-lg
                   shadow-sm outline-none focus:border-neutral-900 focus:ring-2 focus:ring-neutral-900/10"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          // Typing after a selection invalidates it: we must never submit a BBL
          // that no longer corresponds to what is in the box.
          if (selected) onSelect(null);
        }}
        onKeyDown={onKeyDown}
        onFocus={() => { if (items.length > 0) setOpen(true); }}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
      />

      <p className="mt-1.5 text-xs text-neutral-500" aria-live="polite">
        {status === 'loading' && 'Searching addresses…'}
        {status === 'error' &&
          'The city’s address service is not responding, and we have no saved results for this search. Please try again shortly.'}
        {status === 'idle' && stale && !selected &&
          'The city’s address service is down; showing addresses we have looked up before.'}
        {status === 'idle' && selected && `Selected: BBL ${selected.bbl}`}
        {status === 'idle' && !selected && !stale &&
          'Pick an address from the list — we can only report on addresses we can verify.'}
      </p>

      {open && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label="Address suggestions"
          className="absolute z-10 mt-1 max-h-72 w-full overflow-auto rounded-lg border
                     border-neutral-200 bg-white py-1 shadow-lg"
        >
          {items.length === 0 && status !== 'loading' && (
            <li className="px-4 py-3 text-sm text-neutral-500">
              {status === 'error'
                ? 'Could not reach the address service.'
                : 'No matching NYC addresses. Check the street name and borough.'}
            </li>
          )}
          {items.map((s, i) => (
            <li
              key={s.gid}
              id={`${listboxId}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              className={`cursor-pointer px-4 py-2.5 text-sm ${
                i === active ? 'bg-neutral-900 text-white' : 'text-neutral-800'
              }`}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => { e.preventDefault(); choose(s); }}
            >
              <span className="block font-medium">{s.label}</span>
              <span className={`block text-xs ${i === active ? 'text-neutral-300' : 'text-neutral-500'}`}>
                {[s.neighbourhood, s.borough].filter(Boolean).join(' · ')}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
