import Link from 'next/link';
import { Wordmark } from './Wordmark';

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-paper/85 backdrop-blur-sm">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-6 px-5 py-3.5">
        <Link href="/" className="group" aria-label="AptRight home">
          <Wordmark className="transition-opacity group-hover:opacity-70" />
        </Link>
        <nav className="flex items-center gap-5 text-sm">
          <Link
            href="/compare"
            className="hidden text-ink-soft underline-offset-4 transition-colors
                       hover:text-ink hover:underline sm:inline"
          >
            Compare
          </Link>
          <Link
            href="/how-it-works"
            className="hidden text-ink-soft underline-offset-4 transition-colors
                       hover:text-ink hover:underline sm:inline"
          >
            How it works
          </Link>
          <Link
            href="/report"
            className="whitespace-nowrap rounded-sm bg-ink px-3.5 py-1.5 font-medium text-paper
                       transition-transform hover:-translate-y-px hover:shadow-lift"
          >
            Check an address
          </Link>
        </nav>
      </div>
    </header>
  );
}
