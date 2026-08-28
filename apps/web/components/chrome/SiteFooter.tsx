import Link from 'next/link';

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-rule bg-paper-well">
      <div className="page py-10">
        <div className="flex flex-wrap items-start justify-between gap-8">
          <p className="max-w-measure text-sm leading-relaxed text-ink-soft">
            What New York City&rsquo;s housing records say, with the date attached. Not a rating
            of any landlord, and not legal advice.
          </p>
          <nav className="flex flex-col text-sm">
            <Link href="/compare" className="py-2 text-ink-soft underline-offset-4 hover:text-ink hover:underline">
              Compare buildings
            </Link>
            <Link href="/how-it-works" className="py-2 text-ink-soft underline-offset-4 hover:text-ink hover:underline">
              How it works
            </Link>
            <Link href="/what-predicts-a-bad-building" className="py-2 text-ink-soft underline-offset-4 hover:text-ink hover:underline">
              What predicts a bad building
            </Link>
            <Link href="/saved" className="py-2 text-ink-soft underline-offset-4 hover:text-ink hover:underline">
              Saved buildings
            </Link>
            <Link href="/how-it-works#sources" className="py-2 text-ink-soft underline-offset-4 hover:text-ink hover:underline">
              Data sources
            </Link>
            <Link href="/privacy" className="py-2 text-ink-soft underline-offset-4 hover:text-ink hover:underline">
              Privacy
            </Link>
            <Link href="/terms" className="py-2 text-ink-soft underline-offset-4 hover:text-ink hover:underline">
              Terms
            </Link>
            <a
              href="https://hpdonline.nyc.gov"
              target="_blank"
              rel="noreferrer"
              className="py-2 text-ink-soft underline-offset-4 hover:text-ink hover:underline"
            >
              HPD Online ↗
            </a>
          </nav>
        </div>
        <p className="eyebrow mt-8">
          Built on NYC Open Data. Not affiliated with the City of New York.
        </p>
      </div>
    </footer>
  );
}
