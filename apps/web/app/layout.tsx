import type { Metadata, Viewport } from 'next';
import './globals.css';
import { SITE_URL } from '../lib/site';
import { SiteHeader } from '../components/chrome/SiteHeader';
import { SiteFooter } from '../components/chrome/SiteFooter';
import { Analytics } from '@vercel/analytics/next';

export const metadata: Metadata = {
  // Everything absolute is built from this: canonical URL, og:image,
  // twitter:image. It must be a hostname that actually resolves, or link
  // previews load no image at all.
  metadataBase: new URL(SITE_URL),
  title: 'AptRight | What the city knows about your next apartment',
  description:
    'See the housing records New York City already keeps on any address. Open violations, '
    + 'how fast the landlord fixes things, and which trains are close by.',
  openGraph: {
    title: 'AptRight',
    description: 'See what the city knows about an apartment before you sign the lease.',
    type: 'website',
    url: SITE_URL,
    siteName: 'AptRight',
  },
  twitter: { card: 'summary_large_image', title: 'AptRight' },
};

/**
 * The browser chrome around the page -- the address bar on Android, the status
 * bar area on iOS -- takes its colour from here, so it matches the paper rather
 * than sitting as a white band above it.
 */
export const viewport: Viewport = {
  themeColor: '#F6F5F1',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&family=Roboto+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen font-sans text-ink antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50
                     focus:rounded-lg focus:bg-ink focus:px-4 focus:py-2 focus:text-paper"
        >
          Skip to content
        </a>
        <SiteHeader />
        <div id="main">{children}</div>
        <SiteFooter />

        {/*
          Vercel's own page-view counter, and nothing else.

          IT IS SAME-ORIGIN. The script is served from /_vercel/insights on this
          domain and beacons back to the same place, so the Content Security
          Policy needs no opening for it: no third-party script host, no
          third-party connect host, nothing added to the list of parties that
          learn a reader was here. That is the reason to prefer it over a hosted
          analytics product, and it is worth keeping true -- if it ever needs an
          external origin whitelisted, that is a decision to make deliberately
          rather than a header to widen.

          NO COOKIES AND NO CROSS-SITE IDENTIFIER, so there is nothing here that
          requires a consent banner in the jurisdictions that mandate one. What
          it does collect is disclosed in the privacy policy, because a page that
          exists to tell people what is on the record about a building should say
          what goes on the record about them.

          Speed Insights is deliberately absent: it is a separately billed
          product on this account, and a script that beacons measurements into a
          dashboard nobody can open is pure cost to the reader.
        */}
        <Analytics />
      </body>
    </html>
  );
}
