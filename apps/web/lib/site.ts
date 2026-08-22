/**
 * The one canonical origin for this site.
 *
 * WHY THIS IS A CONSTANT AND NOT A STRING IN SIX FILES. The host was hardcoded
 * into robots.txt, the sitemap index, every sitemap entry, the metadataBase
 * that resolves social images, and the JSON-LD `@id`. When the canonical moved
 * from the apex to www, every one of those kept declaring a host that had
 * started redirecting: a canonical tag pointing at a 308, and 136,161 sitemap
 * URLs that all bounced.
 *
 * Google treats a sitemap of redirecting URLs as a signal that the sitemap is
 * wrong, and a self-referencing canonical that redirects is a conflicting
 * instruction. Both are the kind of error that is invisible locally and costs
 * weeks of crawl budget.
 *
 * Override with NEXT_PUBLIC_SITE_URL if the canonical host ever moves again.
 * Whatever it is set to must match the host that serves 200 rather than 308.
 */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.aptright.com'
).replace(/\/$/, '');

/** Absolute URL for a path, for the places that cannot take a relative one. */
export function absoluteUrl(path: string): string {
  return `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}
