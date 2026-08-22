'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ThemeToggle } from './ThemeToggle';
import { useEffect, useRef, useState } from 'react';
import { useShortlist } from '../../lib/shortlist';

/**
 * NAVIGATION AS THE FILE DRAWER.
 *
 * On a wide screen the active section sits on the header's bottom rule like the
 * tab of the folder you have open, the same language as `.sheet-tab`. The tab is
 * drawn by letting each link fill a fixed-height header row, so its own bottom
 * edge lands on the border with no arithmetic.
 *
 * Below the small breakpoint those links used to simply vanish, leaving one
 * button and no way to reach Compare, How it works or the saved list at all.
 * Since more than half the people opening this are standing outside a building
 * on a phone, that was most of the navigation missing for most of the audience.
 *
 * The mobile panel keeps the tab idea rotated: stacked rows with the marker on
 * the leading edge instead of the bottom. It is a disclosure under the header
 * rather than a full screen overlay, because the drawer is a part of this page,
 * not a different place.
 */

const SECTIONS = [
  { href: '/compare', label: 'Compare' },
  { href: '/how-it-works', label: 'How it works' },
  { href: '/saved', label: 'Saved buildings' },
] as const;

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SiteNav() {
  const pathname = usePathname() ?? '/';
  const { list, ready } = useShortlist();
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  // Navigating is the end of the interaction; the panel should not survive it.
  useEffect(() => { setOpen(false); }, [pathname]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') { setOpen(false); toggleRef.current?.focus(); }
    }
    function onPointer(e: PointerEvent) {
      const t = e.target as Node;
      if (!panelRef.current?.contains(t) && !toggleRef.current?.contains(t)) setOpen(false);
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  const count = ready && list.length > 0 ? list.length : null;

  return (
    <>
      <nav className="flex items-stretch gap-5 text-sm" aria-label="Sections">
        {SECTIONS.map(({ href, label }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={`hidden items-center gap-1.5 border-b-2 transition-colors sm:flex ${
                active ? 'border-ink text-ink' : 'border-transparent text-ink-soft hover:text-ink'
              }`}
            >
              {label}
              {href === '/saved' && count !== null && <Tally n={count} />}
            </Link>
          );
        })}

        <div className="hidden self-center sm:flex">
          <ThemeToggle />
        </div>

        <Link
          href="/report"
          className="self-center whitespace-nowrap rounded-sm bg-ink px-3.5 py-1.5 font-medium
                     text-paper transition-colors hover:bg-ink-soft active:bg-ink"
        >
          Check an address
        </Link>

        <button
          ref={toggleRef}
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls="site-drawer"
          aria-label={open ? 'Close menu' : 'Open menu'}
          className="-mr-1 flex items-center rounded-sm px-2 text-ink-soft transition-colors
                     hover:text-ink sm:hidden"
        >
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden className="shrink-0">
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
          {count !== null && !open && (
            <span className="ml-1.5 h-1.5 w-1.5 rounded-full bg-signal" aria-hidden />
          )}
        </button>
      </nav>

      {open && (
        <div
          id="site-drawer"
          ref={panelRef}
          className="absolute inset-x-0 top-full border-b border-rule bg-paper-raised sm:hidden"
        >
          <ul className="page divide-y divide-rule-soft py-1">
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
