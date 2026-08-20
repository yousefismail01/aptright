/**
 * Apartment label normalization.
 *
 * HPD's Apartment column is free text entered by inspectors in the field.
 * "4A", "4-A", "APT 4A", "apt. 4a", "#4A" and "4 A" all denote the same unit,
 * and a user typing "4A" must match every one of them -- otherwise we tell
 * someone their apartment is clean when its violations were simply filed with
 * a hyphen.
 *
 * The column is also used for non-unit locations ("PUBLIC AREA", "BLDG"),
 * which are building-wide and must never be attributed to a specific tenant.
 */

/** Values that denote the whole building rather than one unit. */
const BUILDING_WIDE = new Set([
  '', 'BLDG', 'BUILDING', 'PUBLICAREA', 'PUBLIC', 'PUBAREA', 'ALL', 'NA', 'N/A',
  'NONE', 'ENTIREBUILDING', 'WHOLEBUILDING', 'COMMON', 'COMMONAREA',
]);

/** Prefixes inspectors use interchangeably for "apartment". */
const UNIT_PREFIX = /^(APARTMENTS?|APTS?|UNITS?|SUITES?|STE|NOS?|#)\.?\s*/;

/**
 * Returns a canonical unit label, or null if the value denotes the building
 * as a whole (or is unusable).
 */
export function normalizeApartment(raw: string | null | undefined): string | null {
  if (raw == null) return null;

  let s = raw.toUpperCase().trim();
  // Strip a leading "APT"/"UNIT"/"#" possibly repeated ("APT #4A").
  for (let i = 0; i < 3 && UNIT_PREFIX.test(s); i++) s = s.replace(UNIT_PREFIX, '');

  // Drop every separator: space, hyphen, dot, comma, slash, underscore.
  // "4-A", "4 A" and "4.A" all collapse to "4A".
  const collapsed = s.replace(/[\s\-.,/_]+/g, '');

  if (BUILDING_WIDE.has(collapsed)) return null;
  // Guard against junk like "-" or "???" becoming a phantom unit.
  if (!/[A-Z0-9]/.test(collapsed)) return null;

  return collapsed;
}

/** True when a violation's apartment refers to the unit the user asked about. */
export function matchesUnit(
  violationApartment: string | null | undefined,
  requestedUnit: string | null | undefined,
): boolean {
  const a = normalizeApartment(violationApartment);
  const b = normalizeApartment(requestedUnit);
  return a !== null && b !== null && a === b;
}
