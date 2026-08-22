'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ThemeToggle } from './ThemeToggle';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useShortlist } from '../../lib/shortlist';

/**
 * NAVIGATION AS THE FILE DRAWER.
 *
 * ONE DRAWER, EVERY WIDTH. The sections used to sit inline across the header on
 * a wide screen and collapse into a panel on a narrow one, which meant two
 * layouts to keep honest and two places for the active marker to be drawn
 * differently. They are now always behind the same control, so the header
 * carries exactly two things: who we are, and the one action worth taking.
 *
 * That action is the search, and it is now sized like it: it is what people
 * came to do, and it was competing at equal weight with three links to pages
 * most readers never open.
 *
 * The panel is a disclosure under the header rather than a full screen overlay,
 * because the drawer is part of this page and not a different place. It runs
 * the full width on a phone and sits as a bounded card on the right on a wide
 * screen, under the control that opened it.
 */

const SECTIONS = [
  { href: '/compare', label: 'Compare' },
  { href: '/how-it-works', label: 'How it works' },
  { href: '/saved', label: 'Saved buildings' },
] as const;

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** How long the exit animation in globals.css runs. */
const EXIT_MS = 130;

function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function SiteNav() {
  const pathname = usePathname() ?? '/';
  const { list, ready } = useShortlist();

  /**
   * Two pieces of state, because a panel that fades out has to outlive the
   * decision to close it. `open` is the intent, and drives aria-expanded and
   * which animation plays; `mounted` is whether the element is in the tree at
   * all, and trails it by the length of the exit.
   *
   * Under prefers-reduced-motion there is no exit to wait for, so the delay is
   * skipped entirely rather than leaving a fully opaque panel sitting there for
   * a tenth of a second doing nothing.
   */
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    if (exitTimer.current) clearTimeout(exitTimer.current);
    if (prefersReducedMotion()) { setMounted(false); return; }
    exitTimer.current = setTimeout(() => setMounted(false), EXIT_MS);
  }, []);

  const openDrawer = useCallback(() => {
    if (exitTimer.current) clearTimeout(exitTimer.current);
    setMounted(true);
    setOpen(true);
  }, []);

  // A timer that fires after the component has gone would set state on nothing.
  useEffect(() => () => { if (exitTimer.current) clearTimeout(exitTimer.current); }, []);

  // Navigating is the end of the interaction; the panel should not survive it.
  useEffect(() => { close(); }, [pathname, close]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') { close(); toggleRef.current?.focus(); }
    }
    function onPointer(e: PointerEvent) {
      const t = e.target as Node;
      if (!panelRef.current?.contains(t) && !toggleRef.current?.contains(t)) close();
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open, close]);

  const count = ready && list.length > 0 ? list.length : null;

  return (
    <>
      <nav className="flex items-center gap-3" aria-label="Sections">
        <Link
          href="/report"
          className="whitespace-nowrap rounded-sm bg-ink px-5 py-2.5 text-base font-medium
                     text-paper transition-colors hover:bg-ink-soft active:bg-ink"
        >
          Check an address
        </Link>

        <button
          ref={toggleRef}
          type="button"
          onClick={() => (open ? close() : openDrawer())}
          aria-expanded={open}
          aria-controls="site-drawer"
          aria-label={open ? 'Close menu' : 'Open menu'}
          className="-mr-1 flex items-center rounded-sm px-2 py-2 text-ink-soft
                     transition-colors hover:text-ink"
        >
          <svg width="22" height="22" viewBox="0 0 20 20" aria-hidden className="shrink-0">
            {open ? (
              <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                <path d="M5 5l10 10M15 5L5 15" />
              </g>
            ) : (
              <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                <path d="M3 6h14M3 10h14M3 14h14" />
              </g>
            )}
          </svg>
          {/* Something is in the saved list, and the drawer is the only way to
              see it now, so the header has to say so without opening. */}
          {count !== null && !open && (
            <span className="ml-1.5 h-1.5 w-1.5 rounded-full bg-signal" aria-hidden />
          )}
        </button>
      </nav>

      {mounted && (
        <div
          id="site-drawer"
          ref={panelRef}
          className={`absolute inset-x-0 top-full border-b border-rule bg-paper-raised
                     sm:left-auto sm:right-0 sm:w-72 sm:rounded-sm sm:border ${
            open ? 'drawer-in' : 'drawer-out'
          }`}
        >
          <ul className="page divide-y divide-rule-soft py-1 sm:px-2">
            {SECTIONS.map(({ href, label }) => {
              const active = isActive(pathname, href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-center justify-between gap-3 border-l-2 py-3 pl-3
                                text-sm transition-colors ${
                      active
                        ? 'border-ink bg-paper-sunk font-medium text-ink'
                        : 'border-transparent text-ink-soft active:bg-paper-sunk'
                    }`}
                  >
                    {label}
                    {href === '/saved' && count !== null && <Tally n={count} />}
                  </Link>
                </li>
              );
            })}
            <li className="flex items-center justify-between gap-3 py-3 pl-3 pr-1 text-sm">
              <span className="text-ink-soft">Theme</span>
              <ThemeToggle />
            </li>
          </ul>
        </div>
      )}
    </>
  );
}

/** A count of what is in the drawer, so it belongs in the machine voice. */
function Tally({ n }: { n: number }) {
  return (
    <span className="font-record rounded-sm bg-paper-well px-1.5 py-0.5 text-xs text-ink-soft">
      {n}
    </span>
  );
}
