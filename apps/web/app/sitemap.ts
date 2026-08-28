import type { MetadataRoute } from 'next';
import { notFound } from 'next/navigation';
import { query } from '../lib/db';
import { SITE_URL } from '../lib/site';

/**
 * Only buildings whose page has something worth reading.
 *
 * Two filters, and the second one only became necessary at citywide scale.
 *
 * A building must hold a real record: registered with HPD, or carrying
 * violations. Submitting pages that say "no record on file" is the textbook
 * definition of thin content and it costs the whole domain, not just those URLs.
 *
 * It must also have at least three residential units. Outside Manhattan most
 * lots are one and two family houses, and the neighbourhood comparison that
 * gives a score its meaning is deliberately withheld for them: a percentile
 * needs three or more units and thirty comparable buildings in the same NTA.
 * Citywide that is the difference between 219,914 candidate URLs and 145,864
 * that can actually say something.
 *
 * SHARDED because one sitemap file may hold 50,000 URLs and the city has three
 * times that. Next serves each shard at /sitemap/{id}.xml; robots.txt lists
 * them all. The shard count is fixed rather than derived so that robots.txt and
 * the sitemaps cannot disagree with each other, and a shard past the end of the
 * data returns an empty but valid file.
 */
export const revalidate = 86400;

export const PER_SITEMAP = 45_000;  // the limit is 50,000; leave room to grow
export const SHARDS = 5;            // headroom: 225,000 against 136,157 today

/**
 * Which buildings are worth listing. Shared by the shards and the index so the
 * two can never disagree about how many files there are.
 */
const QUALIFIES = `unit_count_effective >= 3
  AND (in_hpd_registration
       OR open_violations_a + open_violations_b + open_violations_c > 0
       OR total_violations_3yr > 0)`;

/**
 * How many buildings the sitemap covers, so the index can list only the shards
 * that hold something. An empty <urlset> is not a valid sitemap: the spec wants
 * at least one <url>, and advertising an empty file is what produced Google's
 * "Missing XML tag" error.
 */
export async function sitemapBuildingCount(): Promise<number> {
  try {
    const [row] = await query<{ n: string }>(
      `SELECT count(*)::text AS n FROM aptright.building_metrics WHERE ${QUALIFIES}`);
    return Number(row?.n ?? 0);
  } catch {
    return 0;
  }
}

const BASE = SITE_URL;

const STATIC_PAGES: MetadataRoute.Sitemap = [
  { url: BASE, changeFrequency: 'weekly', priority: 1 },
  { url: `${BASE}/how-it-works`, changeFrequency: 'monthly', priority: 0.6 },
  // Higher than the methodology page and every building page. It is the only
  // thing here that is not a public record restated -- the backtest result is
  // ours, and it is the page most likely to be worth a link from somebody else.
  { url: `${BASE}/what-predicts-a-bad-building`, changeFrequency: 'monthly', priority: 0.8 },
  { url: `${BASE}/privacy`, changeFrequency: 'yearly', priority: 0.3 },
  { url: `${BASE}/terms`, changeFrequency: 'yearly', priority: 0.3 },
];

export async function generateSitemaps() {
  return Array.from({ length: SHARDS }, (_, id) => ({ id }));
}

export default async function sitemap(
  { id }: { id: number },
): Promise<MetadataRoute.Sitemap> {
  // Shard ids past the end are still routable, so /sitemap/99.xml would run a
  // query with a four million row OFFSET and mint a cache entry for a file
  // nobody asked for. Refuse before touching the database rather than after.
  const shard = Number(id);
  if (!Number.isInteger(shard) || shard < 0 || shard >= SHARDS) notFound();

  // The static pages ride along in the first shard only, so they are listed
  // once rather than five times.
  const staticPages = shard === 0 ? STATIC_PAGES : [];

  let buildings: { bbl: string; last_refreshed_at: Date | null }[] = [];
  try {
    buildings = await query<{ bbl: string; last_refreshed_at: Date | null }>(
      `SELECT bbl, last_refreshed_at
         FROM aptright.building_metrics
        WHERE ${QUALIFIES}
        ORDER BY open_violations_b + open_violations_c DESC, bbl
        LIMIT $1 OFFSET $2`,
      [PER_SITEMAP, shard * PER_SITEMAP],
    );
  } catch {
    // A sitemap that 500s teaches Search Console to stop asking. An empty one
    // is merely uninformative.
    return staticPages;
  }

  // An empty <urlset> is not a valid sitemap: the spec requires at least one
  // <url>, and Google reports it as "Missing XML tag, parent urlset". A shard
  // past the end of the data should not exist at all rather than exist and be
  // broken, so it 404s. The index already lists only the shards that hold
  // something; this covers anyone who requests one directly, including a
  // Search Console entry submitted before the index existed.
  if (staticPages.length === 0 && buildings.length === 0) notFound();

  return [
    ...staticPages,
    ...buildings.map((b) => ({
      url: `${BASE}/b/${b.bbl}`,
      lastModified: b.last_refreshed_at ?? undefined,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
  ];
}
