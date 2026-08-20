import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import type { AddressSuggestion } from '@aptscore/contracts';
import { CacheService } from '../cache/cache.service.js';

const GEOSEARCH = 'https://geosearch.planninglabs.nyc/v2';
const CACHE_TTL_SECONDS = 60 * 60 * 24; // 24h; PAD changes on a monthly cadence
const UPSTREAM_TIMEOUT_MS = 4_000;

/** Shape of the bits of the Pelias response we rely on. */
interface PeliasFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    gid?: string;
    label?: string;
    borough?: string;
    neighbourhood?: string;
    postalcode?: string;
    // BBL/BIN live HERE -- not at properties.pad_bbl, which does not exist in v2.
    addendum?: { pad?: { bbl?: string; bin?: string } };
  };
}

@Injectable()
export class GeosearchService {
  private readonly log = new Logger(GeosearchService.name);

  constructor(private readonly cache: CacheService) {}

  /**
   * Proxied so we can cache and rate-limit; the browser never calls GeoSearch
   * directly.
   *
   * The suggestions returned here already carry BBL/BIN, which is why there is
   * no second "resolve the selected address" round-trip anywhere in this
   * service. Re-searching by display label would be lossy -- "2442 GARAGE
   * BEDFORD AVENUE" and "2442 BEDFORD AVENUE" are separate PAD records on
   * different lots -- and would reintroduce the wrong-building failure mode.
   */
  async autocomplete(text: string): Promise<AddressSuggestion[]> {
    const query = text.trim().replace(/\s+/g, ' ');
    if (query.length < 3) return [];

    const key = `geo:ac:${query.toLowerCase()}`;
    const cached = await this.cache.get<AddressSuggestion[]>(key);
    if (cached) return cached;

    const url = `${GEOSEARCH}/autocomplete?text=${encodeURIComponent(query)}`;
    let payload: { features?: PeliasFeature[] };
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        headers: { accept: 'application/json' },
      });
      if (!res.ok) throw new Error(`GeoSearch responded ${res.status}`);
      payload = (await res.json()) as { features?: PeliasFeature[] };
    } catch (e) {
      this.log.error(`GeoSearch autocomplete failed: ${(e as Error).message}`);
      throw new ServiceUnavailableException('Address lookup is temporarily unavailable.');
    }

    const suggestions = (payload.features ?? [])
      .map((f) => toSuggestion(f))
      // A record without a BBL cannot be joined to any housing dataset, so it
      // cannot produce a report. Dropping it here is what makes "the user must
      // pick from the list" a real guarantee rather than a UI convention.
      .filter((s): s is AddressSuggestion => s !== null);

    await this.cache.set(key, suggestions, CACHE_TTL_SECONDS);
    return suggestions;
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
