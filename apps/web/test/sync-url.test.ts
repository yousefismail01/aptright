import { describe, it, expect } from 'vitest';
import { buildSyncUrl } from '../lib/sync';

describe('buildSyncUrl', () => {
  const url = buildSyncUrl('2026-08-19T15:07:40.562Z', 50_000);
  const params = new URL(url).searchParams;

  it('requests system fields, without which the cursor cannot advance', () => {
    // Regression guard. Socrata omits :updated_at unless :* is selected. The
    // first version of this sync did not ask for it, so every run re-fetched
    // the same window and reported success while making no progress -- a
    // silent no-op scheduler is worse than one that crashes.
    expect(params.get('$select')).toBe(':*,*');
  });

  it('orders by the same field it filters and paginates on', () => {
    // Paging is only resumable if each page is strictly newer than the last.
    expect(params.get('$order')).toBe(':updated_at');
    expect(params.get('$where')).toContain(':updated_at >');
  });

  it('filters on the watermark, with the trailing Z stripped for SoQL', () => {
    expect(params.get('$where')).toBe(":updated_at > '2026-08-19T15:07:40.562'");
  });

  it('honours the requested page size', () => {
    expect(params.get('$limit')).toBe('50000');
  });
});

describe('buildSyncUrl borough scoping', () => {
  it('syncs the whole city when no borough is configured', () => {
    const w = new URL(buildSyncUrl('2026-08-19T00:00:00.000Z', 5_000, undefined)).searchParams.get('$where');
    expect(w).not.toContain('boroid');
  });

  it('restricts to one borough when configured', () => {
    // A partial deployment that synced the whole city would pull in buildings
    // whose PLUTO rows it does not have -- making them unscoreable -- and grow
    // past the free tier it was sized for.
    const w = new URL(buildSyncUrl('2026-08-19T00:00:00.000Z', 5_000, '1')).searchParams.get('$where');
    expect(w).toContain("boroid = '1'");
    expect(w).toContain(':updated_at >');
  });
});
