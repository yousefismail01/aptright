import type { AddressSuggestion } from '@aptscore/contracts';

/**
 * Buildings under comparison live entirely in the URL.
 *
 * No accounts, no server-side state, and the whole comparison is one link you
 * can send to whoever you are deciding with -- which is the actual moment this
 * feature exists for. Each entry is a compact record separated by "~" so the
 * URL stays readable and a person can eyeball what is in it.
 */
export const MAX_COMPARE = 4;

export interface CompareEntry {
  bbl: string;
  lat: number;
  lon: number;
  label: string;
  unit?: string;
}

export function encodeEntry(e: CompareEntry): string {
  return [e.bbl, e.lat, e.lon, e.unit ?? '', e.label].join('~');
}

export function decodeEntry(raw: string): CompareEntry | null {
  const [bbl, lat, lon, unit, ...rest] = raw.split('~');
  const label = rest.join('~');
  if (!bbl || !/^\d{10}$/.test(bbl) || !label) return null;
  const latN = Number(lat);
  const lonN = Number(lon);
  if (!Number.isFinite(latN) || !Number.isFinite(lonN)) return null;
  return { bbl, lat: latN, lon: lonN, label, ...(unit ? { unit } : {}) };
}

export function entriesToHref(entries: CompareEntry[]): string {
  const p = new URLSearchParams();
  for (const e of entries.slice(0, MAX_COMPARE)) p.append('b', encodeEntry(e));
  return `/compare?${p.toString()}`;
}

export function suggestionToEntry(s: AddressSuggestion, unit?: string): CompareEntry {
  // A suggestion straight from the geocoder always carries these; the optional
  // types exist for shared links, where the BBL alone is enough and the rest is
  // filled in server side.
  return {
    bbl: s.bbl,
    lat: s.lat ?? 0,
    lon: s.lon ?? 0,
    label: s.label ?? `BBL ${s.bbl}`,
    ...(unit ? { unit } : {}),
  };
}
