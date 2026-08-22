import type { MetadataRoute } from 'next';
import { SITE_URL } from '../lib/site';

/**
 * There was no robots.txt at all: the URL 404'd. Crawlers fall back to
 * "everything is allowed", which sounds fine until they spend the crawl budget
 * on report permutations rather than the buildings.
 *
 * /report and /compare are query-string surfaces with effectively unbounded
 * variants and nothing unique to index. The canonical page for a building is
 * always /b/<bbl>.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/report', '/compare', '/saved'],
    },
    // The index, not the shards. It points at all five, so a crawler follows
    // one link and the shard count can change without touching this file.
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
