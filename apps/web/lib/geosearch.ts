import type { AddressSuggestion } from '@aptscore/contracts';
import { cacheGet, cacheSet } from './cache';

const GEOSEARCH = 'https://geosearch.planninglabs.nyc/v2';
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
export async function autocomplete(text: string): Promise<AddressSuggestion[]> {
  const q = text.trim().replace(/\s+/g, ' ');
  if (q.length < 3) return [];

  const key = `geo:ac:${q.toLowerCase()}`;
  const cached = await cacheGet<AddressSuggestion[]>(key);
  if (cached) return cached;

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
    throw new UpstreamError((e as Error).message);
  }

  const suggestions = (payload.features ?? [])
    // A record without a BBL cannot be joined to any housing dataset, so it
    // cannot produce a report. Dropping it here is what makes "the user must
    // pick from the list" a real guarantee rather than a UI convention.
    .map(toSuggestion)
    .filter((s): s is AddressSuggestion => s !== null);

  await cacheSet(key, suggestions, CACHE_TTL_SECONDS);
  return suggestions;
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
