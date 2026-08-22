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

/**
 * Anything reaching here came out of a URL somebody was handed, so none of it
 * is trusted. React escapes markup, which rules out script injection, but a
 * crafted link could still put arbitrary sentences on an aptright.com page
 * under our own header. Bounding the length and dropping control characters
 * keeps a shared comparison to what it claims to be: an address label.
 */
const MAX_LABEL = 200;
const MAX_UNIT = 16;

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\u202a-\u202e\ufeff]/g;

function clean(value: string, max: number): string {
  return value.replace(CONTROL_CHARS, '').trim().slice(0, max);
}

export function decodeEntry(raw: string): CompareEntry | null {
  const [bbl, lat, lon, unit, ...rest] = raw.split('~');
  if (!bbl || !/^\d{10}$/.test(bbl)) return null;
  const label = clean(rest.join('~'), MAX_LABEL);
  if (!label) return null;
  const latN = Number(lat);
  const lonN = Number(lon);
  // Bounded to the planet: these feed distance maths and a map link, and an
  // out-of-range pair describes no lot in New York.
  if (!Number.isFinite(latN) || Math.abs(latN) > 90) return null;
  if (!Number.isFinite(lonN) || Math.abs(lonN) > 180) return null;
  const cleanUnit = unit ? clean(unit, MAX_UNIT) : '';
  return { bbl, lat: latN, lon: lonN, label, ...(cleanUnit ? { unit: cleanUnit } : {}) };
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
