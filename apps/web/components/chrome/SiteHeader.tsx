import Link from 'next/link';
import { Wordmark } from './Wordmark';
import { SiteNav } from './SiteNav';

/**
 * A fixed row height rather than vertical padding, so the nav tabs can fill it
 * and land their own bottom edge on the header's rule without any arithmetic.
 */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-paper/85 backdrop-blur-sm">
      <div className="page relative flex h-16 items-stretch justify-between gap-6">
        <Link href="/" className="group flex items-center" aria-label="AptRight home">
          <Wordmark className="transition-opacity group-hover:opacity-70" />
        </Link>
        <SiteNav />
      </div>
    </header>
  );
}
