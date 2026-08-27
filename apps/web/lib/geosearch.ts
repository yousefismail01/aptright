import type { AddressSuggestion } from '@aptright/contracts';
import { cacheGet, cacheSet } from './cache';
import { query } from './db';

// Overridable so the outage path can actually be exercised. A fallback that
// has never been run is a fallback you do not have.
const GEOSEARCH =
  process.env.GEOSEARCH_BASE_URL ?? 'https://geosearch.planninglabs.nyc/v2';
const CACHE_TTL_SECONDS = 60 * 60 * 24; // PAD changes on a monthly cadence
const UPSTREAM_TIMEOUT_MS = 4_000;

interface PeliasFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    gid?: string; label?: string; borough?: string;
    neighbourhood?: string; postalcode?: string;
    // BBL/BIN live HERE -- not at properties.pad_bbl, which does not exist in v2.
    addendum?: { pad?: { bbl?: string; bin?: string } };
  };
}

export class UpstreamError extends Error {}

export interface AutocompleteResult {
  suggestions: AddressSuggestion[];
  /** True when GeoSearch was unreachable and these came from our own cache. */
  stale: boolean;
}

/** Age beyond which a cached fallback is not worth serving even in an outage. */
const STALE_FALLBACK_MAX_AGE_DAYS = 180;

/**
 * Proxied so we can cache and rate-limit; the browser never calls GeoSearch
 * directly.
 *
 * The suggestions returned here already carry BBL/BIN, which is why there is no
 * second "resolve the selected address" round-trip. Re-searching by display
 * label would be lossy -- "2442 GARAGE BEDFORD AVENUE" and "2442 BEDFORD
 * AVENUE" are separate PAD records on different lots -- and would reintroduce
 * the wrong-building failure mode.
 */
export async function autocomplete(text: string): Promise<AutocompleteResult> {
  // Bounded before anything downstream sees it: the cache key is derived from
  // it, and GeoSearch is a free city service we should not be forwarding
  // arbitrary payloads to. A real address never runs past 120 characters.
  const q = text.trim().replace(/\s+/g, ' ').slice(0, 120);
  if (q.length < 3) return { suggestions: [], stale: false };

  const norm = q.toLowerCase();
  const key = `geo:ac:${norm}`;
  const cached = await cacheGet<AddressSuggestion[]>(key);
  if (cached) return { suggestions: cached, stale: false };

  let payload: { features?: PeliasFeature[] };
  try {
    const res = await fetch(`${GEOSEARCH}/autocomplete?text=${encodeURIComponent(q)}`, {
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      headers: { accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`GeoSearch responded ${res.status}`);
    payload = (await res.json()) as { features?: PeliasFeature[] };
  } catch (e) {
    // GeoSearch is the only route into this product, so an outage there is a
    // total outage unless we can answer from what we have seen before.
    const fallback = await cachedSuggestions(norm);
    if (fallback) return { suggestions: fallback, stale: true };
    throw new UpstreamError((e as Error).message);
  }

  const suggestions = (payload.features ?? [])
    // A record without a BBL cannot be joined to any housing dataset, so it
    // cannot produce a report. Dropping it here is what makes "the user must
    // pick from the list" a real guarantee rather than a UI convention.
    .map(toSuggestion)
    .filter((s): s is AddressSuggestion => s !== null);

  await cacheSet(key, suggestions, CACHE_TTL_SECONDS);
  // Only durable, non-empty results are worth keeping: caching "no matches"
  // would serve a wrong empty answer during a later outage.
  if (suggestions.length > 0) void persist(norm, suggestions);
  return { suggestions, stale: false };
}

async function cachedSuggestions(norm: string): Promise<AddressSuggestion[] | null> {
  try {
    const rows = await query<{ suggestions: AddressSuggestion[] }>(
      `SELECT suggestions FROM aptright.geocode_cache
        WHERE query = $1 AND cached_at > now() - ($2 || ' days')::interval`,
      [norm, STALE_FALLBACK_MAX_AGE_DAYS],
    );
    return rows[0]?.suggestions ?? null;
  } catch {
    return null;
  }
}

async function persist(norm: string, suggestions: AddressSuggestion[]): Promise<void> {
  try {
    await query(
      `INSERT INTO aptright.geocode_cache (query, suggestions, cached_at)
       VALUES ($1, $2::jsonb, now())
       ON CONFLICT (query) DO UPDATE
         SET suggestions = EXCLUDED.suggestions, cached_at = EXCLUDED.cached_at`,
      [norm, JSON.stringify(suggestions)],
    );
  } catch {
    // Best effort: never fail a good lookup because the cache write failed.
  }
}

function toSuggestion(f: PeliasFeature): AddressSuggestion | null {
  const p = f.properties;
  const bbl = p?.addendum?.pad?.bbl;
  const coords = f.geometry?.coordinates;
  if (!p?.gid || !p.label || !bbl || !/^\d{10}$/.test(bbl) || !coords) return null;
  return {
    gid: p.gid,
    label: p.label,
    bbl,
    bin: p.addendum?.pad?.bin ?? null,
    borough: p.borough ?? null,
    neighbourhood: p.neighbourhood ?? null,
    postalcode: p.postalcode ?? null,
    lon: coords[0],
    lat: coords[1],
  };
}
