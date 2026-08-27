import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AddressSuggestion } from '@aptright/contracts';
import { decodeEntry, encodeEntry } from '../lib/compare-params';
import { buildSyncUrl } from '../lib/sync';
import { violationSourceUrl } from '../lib/format';

/**
 * These cover the boundaries that untrusted input crosses. They are cheap to
 * run and they fail loudly if someone later relaxes a bound, which is the only
 * way a validation rule stays true a year from now.
 */

/** Built by code point so the fixtures stay legible in a diff. */
const RLO = String.fromCharCode(0x202e); // right-to-left override
const NUL = String.fromCharCode(0x0000);

function hasHiddenCharacters(text: string): boolean {
  return [...text].some((ch) => {
    const cp = ch.codePointAt(0) ?? 0;
    return cp < 0x20 || (cp >= 0x7f && cp <= 0x9f) || (cp >= 0x200b && cp <= 0x202e);
  });
}

describe('compare links carry untrusted text', () => {
  const ok = '1020780011~40.826817~-73.948861~~543 WEST 146 STREET';

  it('accepts a well formed entry', () => {
    expect(decodeEntry(ok)).toMatchObject({ bbl: '1020780011', label: '543 WEST 146 STREET' });
  });

  it('rejects a bbl that is not ten digits', () => {
    expect(decodeEntry('102078001~40.8~-73.9~~Somewhere')).toBeNull();
    expect(decodeEntry("1020780011'; DROP TABLE~40.8~-73.9~~x")).toBeNull();
  });

  it('caps the label so a link cannot carry a page of text', () => {
    const long = `1020780011~40.8~-73.9~~${'A'.repeat(5000)}`;
    expect(decodeEntry(long)!.label).toHaveLength(200);
  });

  it('strips control characters and bidi overrides from the label', () => {
    // A right-to-left override can make a label read as something other than
    // what it is; a NUL can truncate it in whatever reads it next.
    const label = decodeEntry(`1020780011~40.8~-73.9~~Safe${RLO}evil${NUL} place`)!.label;
    expect(label).toBe('Safeevil place');
    expect(hasHiddenCharacters(label)).toBe(false);
  });

  it('rejects coordinates that are off the planet', () => {
    expect(decodeEntry('1020780011~999~-73.9~~x')).toBeNull();
    expect(decodeEntry('1020780011~40.8~1e400~~x')).toBeNull();
    expect(decodeEntry('1020780011~NaN~-73.9~~x')).toBeNull();
  });

  it('bounds the unit label too', () => {
    expect(decodeEntry(`1020780011~40.8~-73.9~${'9'.repeat(90)}~x`)!.unit).toHaveLength(16);
  });

  it('round trips what it accepts', () => {
    const entry = decodeEntry(ok)!;
    expect(decodeEntry(encodeEntry(entry))).toEqual(entry);
  });
});

describe('the report request schema bounds every field', () => {
  it('requires a ten digit bbl', () => {
    expect(AddressSuggestion.safeParse({ bbl: '10207800111' }).success).toBe(false);
    expect(AddressSuggestion.safeParse({ bbl: '1020780011' }).success).toBe(true);
  });

  it('refuses an unbounded label', () => {
    expect(AddressSuggestion.safeParse({ bbl: '1020780011', label: 'A'.repeat(201) }).success)
      .toBe(false);
  });

  it('refuses coordinates outside the planet', () => {
    expect(AddressSuggestion.safeParse({ bbl: '1020780011', lat: 91 }).success).toBe(false);
    expect(AddressSuggestion.safeParse({ bbl: '1020780011', lon: Infinity }).success).toBe(false);
  });
});

describe('the sync query refuses literals it did not expect', () => {
  it('builds a url from a clean watermark', () => {
    expect(buildSyncUrl('2026-08-01T00:00:00.000', 5000, '1', 'row-abc')).toContain('$where=');
  });

  it('throws rather than concatenate a malformed timestamp', () => {
    expect(() => buildSyncUrl("2026-08-01' OR '1'='1", 5000)).toThrow(/ISO timestamp/);
  });

  it('throws on a watermark id that is not an opaque token', () => {
    expect(() => buildSyncUrl('2026-08-01T00:00:00', 5000, '1', "a' OR '1'='1"))
      .toThrow(/opaque token/);
  });

  it('throws on a non numeric borough', () => {
    expect(() => buildSyncUrl('2026-08-01T00:00:00', 5000, "1' OR '1'='1")).toThrow(/borough/);
  });

  it('throws on an out of range page size', () => {
    expect(() => buildSyncUrl('2026-08-01T00:00:00', 10 ** 9)).toThrow(/page size/);
  });
});

describe('every violation stays traceable without carrying its own URL', () => {
  // The URL used to be stored per violation and was identical for nearly every
  // row of a building: 40KB of one repeated string on a 658 violation report.
  it('points at HPD Online when a BuildingID exists', () => {
    expect(violationSourceUrl({ buildingId: 42077, violationId: 1 }))
      .toBe('https://hpdonline.nyc.gov/hpdonline/building/42077/violations');
  });

  it('falls back to the open data record when it does not', () => {
    expect(violationSourceUrl({ buildingId: null, violationId: 18474648 }))
      .toContain('violationid=18474648');
  });

  it('never returns an empty or relative link', () => {
    for (const v of [
      { buildingId: 1, violationId: 1 },
      { buildingId: null, violationId: 2 },
      { buildingId: 0, violationId: 3 },
    ]) {
      expect(violationSourceUrl(v)).toMatch(/^https:\/\//);
    }
  });
});

/**
 * A preview deployment inherits the project's environment variables, which for
 * this project means the production DATABASE_URL and the production
 * CRON_SECRET. Every branch pushed for review therefore publishes a set of
 * endpoints that can rewrite the live database, at a URL that changes with each
 * commit and that nobody is watching.
 *
 * Vercel does not schedule crons on previews, so nothing fires them on its own.
 * The exposure is that the URL exists and works.
 */
describe('cron endpoints belong to one deployment', () => {
  const source = readFileSync(
    new URL('../lib/cron-auth.ts', import.meta.url), 'utf8');

  it('checks the environment before it checks the secret', () => {
    const env = source.indexOf('VERCEL_ENV');
    const secret = source.indexOf('process.env.CRON_SECRET');
    expect(env).toBeGreaterThan(-1);
    // Order matters: a preview holding a valid secret must still be refused.
    expect(env).toBeLessThan(secret);
  });

  it('refuses any environment that is set and is not production', () => {
    expect(source).toContain("env !== 'production'");
  });
});
