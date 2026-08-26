/**
 * Security headers follow the OWASP Secure Headers Project baseline.
 *
 * One deliberate compromise: script-src carries 'unsafe-inline'. Next's App
 * Router inlines the hydration and flight payloads into every document, and the
 * only way to whitelist those strictly is a per-request nonce from middleware,
 * which forces every page out of the static cache. What the policy still buys
 * is the part that matters most here: no script may be *loaded* from anywhere
 * but this origin, nothing can be framed, no <base> can be injected to rewrite
 * relative URLs, and no form can post off-site.
 *
 * Two places use dangerouslySetInnerHTML and neither is a sink: both are
 * JSON-LD blocks, and both escape < before it reaches the tag. Every other
 * value on every page goes through a React text node, so inline injection has
 * no route in to begin with.
 *
 * Dev needs 'unsafe-eval' for React Fast Refresh; production does not get it.
 */
const dev = process.env.NODE_ENV === 'development';

const csp = [
  "default-src 'self'",
  // In production both Vercel scripts are served from /_vercel on this domain,
  // so 'self' covers them and no third-party script host is whitelisted. In
  // development the analytics package loads its debug build from
  // va.vercel-scripts.com instead, which the policy would otherwise block and
  // fill the console with. Allowed for dev only: production must not learn to
  // trust that origin.
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval' https://va.vercel-scripts.com" : ''}`,
  // Tailwind emits a stylesheet, but Next still inlines critical styles.
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  // data: covers the inline SVG icons; blob: covers the generated OG images.
  // The map's own tiles come from inside its frame, so img-src does not need
  // opening for it. data: covers the inline SVG icons, blob: the OG images.
  "img-src 'self' data: blob:",
  // The browser only ever calls our own API. Nothing third-party, no beacons.
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self' blob:",
  // Google's Maps Embed API, and nothing else. Narrow on purpose: this is the
  // only third party allowed to frame anything on this site, and the embed is
  // the only reason the directive is not 'none'.
  "frame-src https://www.google.com",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ');

/** Applied to every response, including API routes and static assets. */
const baseHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Legacy sibling of frame-ancestors, for browsers that predate CSP level 2.
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Two years, subdomains included, and eligible for the preload list.
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  // This app asks for no device permissions at all, so deny the lot -- with one
  // exception. The Maps embed ships a fullscreen control, and a blanket
  // `fullscreen=()` denies it to every frame including that one, so the button
  // rendered and did nothing while Google's script logged the refusal to the
  // console on every report page. Named origin rather than a wildcard: this
  // grants fullscreen to the map frame and to nothing else, and the browser
  // still requires a user gesture and still shows its own exit notice.
  {
    key: 'Permissions-Policy',
    value: 'accelerometer=(), autoplay=(), camera=(), display-capture=(), encrypted-media=(), '
      + 'fullscreen=(self "https://www.google.com"), '
      + 'geolocation=(), gyroscope=(), magnetometer=(), microphone=(), '
      + 'midi=(), payment=(), picture-in-picture=(), publickey-credentials-get=(), '
      + 'screen-wake-lock=(), usb=(), xr-spatial-tracking=()',
  },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@aptscore/contracts', '@aptscore/scoring'],
  // API routes live in this app (app/api/**). There is no separate API service
  // to proxy to: one Vercel project means one build, one cold start, and no
  // service-to-service hop on every report.
  serverExternalPackages: ['pg'],
  // Naming the framework and version in every response only helps someone
  // matching us against a CVE list.
  poweredByHeader: false,
  async headers() {
    return [
      { source: '/:path*', headers: baseHeaders },
      {
        // The violation list is the city's public record for one tax lot, keyed
        // by that lot's public identifier. Nothing about the caller is in it, so
        // it is allowed in a shared cache — and it has to be, or every panel
        // open is five database queries. Listed before the blanket rule below
        // because the first match wins.
        source: '/api/violations/:bbl*',
        headers: [{ key: 'Cache-Control', value: 'public, s-maxage=86400, max-age=0' }],
      },
      {
        // Same reasoning, same data. A whole report for one tax lot, keyed by
        // that lot's public identifier and the apartment asked for. Listed
        // before the blanket no-store below, because the first match wins.
        source: '/api/report/:bbl*',
        headers: [{ key: 'Cache-Control', value: 'public, s-maxage=86400, max-age=0' }],
      },
      {
        // The hero photograph is decorative, unchanging and 218KB. Next gives
        // everything in public/ `max-age=0, must-revalidate`, which is right
        // for a file that might change and wrong for this one: it costs every
        // visitor a conditional request to be told nothing has changed.
        //
        // An hour rather than a year because the filename carries no content
        // hash, so a long max-age would pin the old photo in browsers that
        // already have it. An hour of staleness is the price of being able to
        // swap the image and see it.
        source: '/hero-skyline.jpg',
        headers: [{
          key: 'Cache-Control',
          value: 'public, max-age=3600, stale-while-revalidate=86400',
        }],
      },
      {
        // Report responses are keyed to whatever address the caller asked for
        // and must never sit in a shared cache.
        source: '/api/:path*',
        headers: [{ key: 'Cache-Control', value: 'no-store, max-age=0' }],
      },
      // Link previews and tab icons are rendered by other origins (Slack,
      // iMessage, X), and a same-origin CORP would block them. Listed one by
      // one rather than pattern matched, so nothing else inherits the opening.
      ...['/b/:bbl/opengraph-image', '/opengraph-image.png', '/twitter-image.png',
        '/icon.svg', '/icon.png', '/apple-icon.png', '/favicon.ico'].map((source) => ({
        source,
        headers: [{ key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' }],
      })),
    ];
  },
};
export default nextConfig;
