import type { Metadata } from 'next';
import './globals.css';
import { SiteHeader } from '../components/chrome/SiteHeader';
import { SiteFooter } from '../components/chrome/SiteFooter';

export const metadata: Metadata = {
  // Points at www because the apex has no DNS record yet. Everything absolute
  // -- canonical URL, og:image, twitter:image -- is built from this, so
  // pointing it at a hostname that does not resolve means link previews load
  // no image at all. Switch to the apex once it resolves.
  metadataBase: new URL('https://www.aptright.com'),
  title: 'AptRight | What the city knows about your next apartment',
  description:
    'See the housing records New York City already keeps on any address. Open violations, '
    + 'how fast the landlord fixes things, and which trains are close by.',
  openGraph: {
    title: 'AptRight',
    description: 'See what the city knows about an apartment before you sign the lease.',
    type: 'website',
    url: 'https://www.aptright.com',
    siteName: 'AptRight',
  },
  twitter: { card: 'summary_large_image', title: 'AptRight' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=IBM+Plex+Sans:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen font-sans text-ink antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50
                     focus:rounded-sm focus:bg-ink focus:px-4 focus:py-2 focus:text-paper"
        >
          Skip to content
        </a>
        <SiteHeader />
        <div id="main">{children}</div>
        <SiteFooter />
      </body>
    </html>
  );
}
