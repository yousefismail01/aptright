'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { AddressSuggestion } from '@aptscore/contracts';

const DEBOUNCE_MS = 250;
const MIN_QUERY = 3;

interface Props {
  onSelect: (s: AddressSuggestion | null) => void;
  selected: AddressSuggestion | null;
  size?: 'default' | 'hero';
  autoFocus?: boolean;
  /**
   * Text to start with, for the case where we already know what the reader is
   * looking at. Shown but never searched on: seeding the box and firing a
   * request for a term nobody typed would spend a call on the city's geocoder
   * to tell someone what they are already reading.
   */
  initialQuery?: string;
}

/**
 * ARIA 1.2 combobox over NYC GeoSearch.
 *
 * The user MUST pick from the list -- there is no free-text submit path. Every
 * suggestion carries a real BBL from the city's address database, which is what
 * makes "we are reporting on the building you meant" a guarantee rather than a
 * hope. This is the product's single most important correctness property.
 */
export function AddressAutocomplete({
  onSelect, selected, size = 'default', autoFocus, initialQuery = '',
}: Props) {
  const [query, setQuery] = useState(initialQuery);
  const [items, setItems] = useState<AddressSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [stale, setStale] = useState(false);
  const listboxId = useId();
  // Guards against a slow early request overwriting a fast later one.
  const requestSeq = useRef(0);
  // The seeded value is text we put there, not a search anybody asked for.
  const unsearched = useRef(initialQuery);

  useEffect(() => {
    if (selected && query === (selected.label ?? '')) return;
    if (unsearched.current && query === unsearched.current) return;
    if (query.trim().length < MIN_QUERY) {
      setItems([]); setOpen(false); setStatus('idle');
      return;
    }
    const seq = ++requestSeq.current;
    const timer = setTimeout(async () => {
      setStatus('loading');
      try {
        const res = await fetch(`/api/address/autocomplete?q=${encodeURIComponent(query)}`);
        if (!res.ok && res.status !== 503) throw new Error(String(res.status));
        const data = (await res.json()) as {
          suggestions: AddressSuggestion[]; stale?: boolean;
        };
        if (seq !== requestSeq.current) return; // a newer keystroke already won
        setItems(data.suggestions);
        setStale(Boolean(data.stale));
        setOpen(true);
        setActive(data.suggestions.length > 0 ? 0 : -1);
        setStatus(!res.ok && data.suggestions.length === 0 ? 'error' : 'idle');
      } catch {
        if (seq !== requestSeq.current) return;
        setItems([]); setStatus('error'); setOpen(true);
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, selected]);

  function choose(s: AddressSuggestion) {
    onSelect(s);
    setQuery(s.label ?? `BBL ${s.bbl}`);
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

  const hero = size === 'hero';

  return (
    <div className="relative">
      <label htmlFor={`${listboxId}-input`} className="eyebrow mb-2 block">
        New York City address
      </label>

      <div className="relative">
        <span
          aria-hidden
          className={`pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-faint
                      ${hero ? 'text-lg' : 'text-base'}`}
        >
          ⌕
        </span>
        <input
          id={`${listboxId}-input`}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listboxId}-opt-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          autoFocus={autoFocus}
          placeholder="e.g. 2400 Valentine Ave"
          className={`w-full rounded-sm bg-paper-well pl-11 pr-11 outline-none
                      transition-colors hover:border-rule-strong focus:border-ink
                      ${hero
                        ? 'border-2 border-rule-strong py-4 text-lg placeholder:text-ink-faint md:text-xl'
                        : 'border border-rule py-3 text-base placeholder:text-ink-mute'}`}
          value={query}
          onChange={(e) => {
            unsearched.current = '';
            setQuery(e.target.value);
            // Typing after a selection invalidates it: we must never submit a
            // BBL that no longer corresponds to what is in the box.
            if (selected) onSelect(null);
          }}
          onKeyDown={onKeyDown}
          onFocus={(e) => {
            // A prefilled box is there to be replaced, not appended to, so the
            // first keystroke should overwrite the address already in it.
            if (unsearched.current) e.currentTarget.select();
            if (items.length > 0) setOpen(true);
          }}
          onBlur={() => setTimeout(() => setOpen(false), 140)}
        />
        {status === 'loading' && (
          <span
            aria-hidden
            className="pointer-events-none absolute right-4 top-1/2 flex -translate-y-1/2 gap-1"
          >
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="placeholder h-1 w-1 rounded-full"
                style={{ animationDelay: `${i * 180}ms`, animationDuration: '1s' }}
              />
            ))}
          </span>
        )}
      </div>

      <p className="mt-2 min-h-[1.25rem] text-sm text-ink-faint" aria-live="polite">
        {status === 'loading' && 'Searching the city address file…'}
        {status === 'error' &&
          'The city’s address service is down, and we have nothing saved for this search. Try again shortly.'}
        {status === 'idle' && selected && (
          <span className="font-record text-xs">BBL {selected.bbl}</span>
        )}
        {status === 'idle' && !selected && stale &&
          'City address service is down. Showing addresses looked up earlier.'}
        {status === 'idle' && !selected && !stale &&
          'Pick one from the list. We only report on addresses the city can confirm.'}
      </p>

      {(open || status === 'loading') && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label="Address suggestions"
          className="absolute z-20 mt-1 max-h-80 w-full overflow-auto rounded-sm
                     border border-rule-strong bg-paper-raised"
        >
          {/* Rows arriving, in the shape they will arrive in. An empty box
              under a field someone is typing into reads as "no match". */}
          {status === 'loading' && items.length === 0 && [0, 1, 2].map((i) => (
            <li key={`ph-${i}`} className="border-b border-rule-soft px-4 py-3 last:border-b-0">
              <div className="placeholder h-3.5" style={{
                width: `${72 - i * 14}%`, animationDelay: `${i * 120}ms`,
              }} />
              <div className="placeholder placeholder-slow mt-1.5 h-2.5 w-24" />
            </li>
          ))}
          {items.length === 0 && status !== 'loading' && (
            <li className="px-4 py-3.5 text-sm text-ink-faint">
              {status === 'error'
                ? 'Could not reach the address service.'
                : 'No match in the city address file. Check the spelling, or add the borough.'}
            </li>
          )}
          {items.map((s, i) => (
            <li
              key={s.gid ?? `${s.bbl}-${i}`}
              id={`${listboxId}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              className={`cursor-pointer border-b border-rule-soft px-4 py-3 last:border-b-0
                          ${i === active ? 'bg-ink text-paper' : ''}`}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => { e.preventDefault(); choose(s); }}
            >
              <span className="block text-sm font-medium">{s.label}</span>
              <span className={`block text-xs ${i === active ? 'text-paper/70' : 'text-ink-faint'}`}>
                {[s.neighbourhood, s.borough].filter(Boolean).join(' · ') || 'New York'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
