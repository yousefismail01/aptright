import Link from 'next/link';
import { Wordmark } from './Wordmark';
import { SiteNav } from './SiteNav';

/**
 * Three things, left to right: who we are, where you can go, and the one action
 * worth taking. The sections sit beside the wordmark rather than behind a
 * control, and the search stays hard right on its own, because it is not a
 * section of the site -- it is the thing the site does.
 *
 * ONE ROW ON A DESKTOP, TWO ON A PHONE, and the nav is rendered once either
 * way. `flex-wrap` with an order override moves it onto its own line below the
 * small breakpoint instead of squeezing it to nothing between the wordmark and
 * the button -- a flex child with no room left does not shrink gracefully, it
 * disappears, which is how a header ends up with no navigation in it.
 *
 * The row is a fixed height rather than vertical padding so the nav tabs can
 * fill it and land their own bottom edge on a rule without any arithmetic: the
 * header's own rule on a wide screen, the divider above the second line on a
 * narrow one.
 */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-paper/85 backdrop-blur-sm">
      <div className="page flex flex-wrap items-stretch gap-x-5">
        <Link
          href="/"
          className="group flex h-16 shrink-0 items-center"
          aria-label="AptRight home"
        >
          <Wordmark className="transition-opacity group-hover:opacity-70" />
        </Link>

        <SiteNav
          className="order-last h-12 w-full border-t border-rule-soft
                     sm:order-none sm:h-16 sm:w-auto sm:flex-1 sm:border-t-0"
        />

        <Link
          href="/report"
          className="ml-auto shrink-0 self-center whitespace-nowrap rounded-sm bg-ink px-5
                     py-2.5 text-base font-medium text-paper transition-colors
                     hover:bg-ink-soft active:bg-ink sm:ml-0"
        >
          Check an address
        </Link>
      </div>
    </header>
  );
}
