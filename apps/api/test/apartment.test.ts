import { describe, it, expect } from 'vitest';
import { normalizeApartment, matchesUnit } from '../src/violations/apartment.js';

describe('normalizeApartment', () => {
  it('collapses every spelling of the same unit', () => {
    for (const raw of ['4A', '4-A', '4 A', '4.A', 'APT 4A', 'apt. 4a', '#4A', 'Apt #4-A', 'UNIT 4A']) {
      expect(normalizeApartment(raw)).toBe('4A');
    }
  });

  it('preserves distinct units', () => {
    expect(normalizeApartment('4A')).not.toBe(normalizeApartment('4B'));
    expect(normalizeApartment('14A')).not.toBe(normalizeApartment('4A'));
  });

  it('keeps non-numeric unit names', () => {
    expect(normalizeApartment('PH 2')).toBe('PH2');
    expect(normalizeApartment('BSMT')).toBe('BSMT');
    expect(normalizeApartment('REAR')).toBe('REAR');
  });

  it('treats building-wide markers as not a unit', () => {
    for (const raw of ['', '   ', 'BLDG', 'Building', 'PUBLIC AREA', 'ALL', 'N/A', null, undefined]) {
      expect(normalizeApartment(raw as string)).toBeNull();
    }
  });

  it('rejects punctuation-only junk rather than inventing a unit', () => {
    expect(normalizeApartment('---')).toBeNull();
    expect(normalizeApartment('.')).toBeNull();
  });
});

describe('matchesUnit', () => {
  it('matches across spelling variants', () => {
    expect(matchesUnit('APT 4-A', '4a')).toBe(true);
  });

  it('never matches a building-wide violation to a specific unit', () => {
    // The safety property: a "PUBLIC AREA" violation must not be reported as
    // belonging to the tenant's apartment.
    expect(matchesUnit('PUBLIC AREA', '4A')).toBe(false);
    expect(matchesUnit(null, '4A')).toBe(false);
    expect(matchesUnit('4A', null)).toBe(false);
  });

  it('does not match different units', () => {
    expect(matchesUnit('4A', '4B')).toBe(false);
  });
});
