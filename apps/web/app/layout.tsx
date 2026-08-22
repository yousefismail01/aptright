import type { Metadata } from 'next';
import './globals.css';
import { SITE_URL } from '../lib/site';
import { SiteHeader } from '../components/chrome/SiteHeader';
import { SiteFooter } from '../components/chrome/SiteFooter';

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
      </body>
    </html>
  );
}
