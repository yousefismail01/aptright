'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useShortlist } from '../../lib/shortlist';

/**
 * NAVIGATION AS THE FILE DRAWER.
 *
 * The active section sits on the header's bottom rule like the tab of the
 * folder you have open, the same language as `.sheet-tab`. The tab is drawn by
 * letting each link fill a fixed-height header row, so its own bottom edge
 * lands on the border with no arithmetic.
 *
 * EVERYTHING IS VISIBLE AT EVERY WIDTH. There is no disclosure and nothing
 * behind a control: three sections is not enough to hide, and a menu that has
 * to be opened to discover it holds three links costs a press to tell you
 * something the space could have said outright.
 *
 * ON A PHONE IT TAKES ITS OWN LINE. Beside the wordmark and a full width
 * action there is no room left, and a flex child with nothing to give collapses
 * to zero -- which is not a tighter layout, it is the links being invisible
 * again with extra steps. A second row costs forty pixels of a phone screen and
 * keeps every section reachable, which is the trade the drawer was making badly.
 *
 * Within its line the row scrolls sideways rather than wrapping, the same
 * behaviour the report's category tabs use, so the gesture is not new.
 */

const SECTIONS = [
  { href: '/compare', label: 'Compare' },
  { href: '/how-it-works', label: 'How it works' },
  { href: '/saved', label: 'Saved buildings' },
] as const;

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SiteNav({ className = '' }: { className?: string }) {
  const pathname = usePathname() ?? '/';
  const { list, ready } = useShortlist();

  // Nothing until the browser has read local storage: a count rendered from an
  // empty server-side list would flash zero at somebody who has four saved.
  const count = ready && list.length > 0 ? list.length : null;

  return (
    <nav
      aria-label="Sections"
      className={`flex min-w-0 items-stretch gap-5 overflow-x-auto text-sm
                  [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}
    >
      {SECTIONS.map(({ href, label }) => {
        const active = isActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2
                        transition-colors ${
              active ? 'border-ink text-ink' : 'border-transparent text-ink-soft hover:text-ink'
            }`}
          >
            {label}
            {href === '/saved' && count !== null && <Tally n={count} />}
          </Link>
        );
      })}
    </nav>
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
