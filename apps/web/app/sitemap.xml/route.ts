import { PER_SITEMAP, SHARDS, sitemapBuildingCount } from '../sitemap';
import { SITE_URL } from '../../lib/site';

/**
 * A sitemap index, so there is one URL to submit rather than five.
 *
 * Next's `generateSitemaps` serves the shards at /sitemap/{id}.xml but does not
 * publish an index over them, which left /sitemap.xml returning a 404 — the
 * exact address every webmaster tool, and every person, tries first.
 *
 * WHY THE COUNT IS QUERIED RATHER THAN CONSTANT. `SHARDS` is headroom: five
 * files of 45,000 against 136,157 qualifying buildings, so the fifth is empty.
 * An empty `<urlset>` is not a valid sitemap — the spec requires at least one
 * `<url>` — and Google reported exactly that: "Sitemap can be read, but has
 * errors. Missing XML tag." Listing a file we know is empty is the bug; the
 * index now advertises only the shards that hold something.
 *
 * Growth is handled without a deploy: when the 180,001st building qualifies the
 * count rises and the fifth shard starts being listed on the next revalidate.
 */
export const revalidate = 86400;

export async function GET(): Promise<Response> {
  const count = await sitemapBuildingCount();

  // At least one, so a database blip yields a valid index rather than an empty
  // one. Shard 0 always carries the static pages, so it is never empty.
  const needed = Math.min(SHARDS, Math.max(1, Math.ceil(count / PER_SITEMAP)));

  const now = new Date().toISOString();
  const entries = Array.from({ length: needed }, (_, id) =>
    '  <sitemap>\n'
    + `    <loc>${SITE_URL}/sitemap/${id}.xml</loc>\n`
    + `    <lastmod>${now}</lastmod>\n`
    + '  </sitemap>').join('\n');

  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + `${entries}\n`
    + '</sitemapindex>\n';

  return new Response(xml, {
    headers: {
      'content-type': 'application/xml',
      // Matches the shards' own revalidate so a crawler is never told the index
      // is fresher than the files it points at.
      'cache-control': 'public, max-age=0, s-maxage=86400',
    },
  });
}
