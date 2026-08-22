'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * The buildings someone is considering, kept in their own browser.
 *
 * People look at eight or ten apartments over a few weeks, so a tool that
 * forgets every lookup gives them no reason to come back tomorrow. A list fixes
 * that, and it does not need an account to do it.
 *
 * Deliberately localStorage and nothing else. Asking for an email before a
 * renter has decided the product is useful would cost far more sign-ups than it
 * would ever capture, and a shortlist is not data anyone needs on a server.
 */
const KEY = 'aptright.shortlist.v1';
const MAX = 12;

export interface SavedBuilding {
  bbl: string;
  label: string;
  score: number | null;
  savedAt: number;
}

function read(): SavedBuilding[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as SavedBuilding[]) : [];
    return Array.isArray(list) ? list.filter((b) => /^\d{10}$/.test(b?.bbl ?? '')) : [];
  } catch {
    return [];
  }
}

function write(list: SavedBuilding[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
    // Same-tab listeners; the storage event only fires in other tabs.
    window.dispatchEvent(new Event('aptright:shortlist'));
  } catch {
    // Private browsing and full quotas both throw. Losing the list is a poor
    // experience but never a broken page.
  }
}

export function useShortlist() {
  const [list, setList] = useState<SavedBuilding[]>([]);
  /** False until the first read lands. Empty and unread are different states. */
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setList(read());
    setReady(true);
    const sync = () => setList(read());
    window.addEventListener('aptright:shortlist', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('aptright:shortlist', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const save = useCallback((b: Omit<SavedBuilding, 'savedAt'>) => {
    const next = [{ ...b, savedAt: Date.now() }, ...read().filter((x) => x.bbl !== b.bbl)];
    write(next);
    setList(next.slice(0, MAX));
  }, []);

  const remove = useCallback((bbl: string) => {
    const next = read().filter((x) => x.bbl !== bbl);
    write(next);
    setList(next);
  }, []);

  const has = useCallback((bbl: string) => list.some((x) => x.bbl === bbl), [list]);

  return { list, ready, save, remove, has };
}
