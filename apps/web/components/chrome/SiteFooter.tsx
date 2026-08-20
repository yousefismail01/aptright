import Link from 'next/link';

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-rule bg-paper-sunk/60">
      <div className="mx-auto max-w-5xl px-5 py-10">
        <div className="flex flex-wrap items-start justify-between gap-8">
          <p className="max-w-measure text-sm leading-relaxed text-ink-soft">
            AptRight reports what New York City&rsquo;s own housing records say, with the dates
            they say it. It does not rate landlords, and it is not legal advice.
          </p>
          <nav className="flex flex-col gap-2 text-sm">
            <Link href="/compare" className="text-ink-soft underline-offset-4 hover:text-ink hover:underline">
              Compare buildings
            </Link>
            <Link href="/how-it-works" className="text-ink-soft underline-offset-4 hover:text-ink hover:underline">
              How it works
            </Link>
            <Link href="/how-it-works#sources" className="text-ink-soft underline-offset-4 hover:text-ink hover:underline">
              Data sources
            </Link>
            <a
              href="https://hpdonline.nyc.gov"
              target="_blank"
              rel="noreferrer"
              className="text-ink-soft underline-offset-4 hover:text-ink hover:underline"
            >
              HPD Online ↗
            </a>
          </nav>
        </div>
        <p className="eyebrow mt-8">
          Built on NYC Open Data · Not affiliated with the City of New York
        </p>
      </div>
    </footer>
  );
}
