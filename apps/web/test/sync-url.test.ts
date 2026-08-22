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

  it('orders by the same fields it filters and paginates on', () => {
    // Paging is only resumable if the ordering matches the cursor exactly.
    // The pair, not the timestamp alone -- see the total-order tests below.
    expect(params.get('$order')).toBe(':updated_at,:id');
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

describe('buildSyncUrl cursor is a total order', () => {
  // This dataset is rewritten in bulk: 6,012,808 rows share one :updated_at.
  // Paging on the timestamp alone means any page boundary landing inside such a
  // block skips every remaining row that shares it -- silently, and
  // permanently, because the watermark has already moved past. Production lost
  // ~95,000 rows to exactly this and reported itself caught up.
  it('falls back to a timestamp-only cursor on a cold start', () => {
    const w = new URL(buildSyncUrl('2026-08-19T00:00:00.000Z', 5_000, undefined, null))
      .searchParams.get('$where');
    expect(w).toBe(":updated_at > '2026-08-19T00:00:00.000'");
  });

  it('breaks ties on :id once it has one', () => {
    const w = new URL(
      buildSyncUrl('2026-08-19T00:00:00.000Z', 5_000, undefined, 'row-abc.def_ghi'),
    ).searchParams.get('$where');
    expect(w).toContain(":updated_at > '2026-08-19T00:00:00.000'");
    expect(w).toContain(":updated_at = '2026-08-19T00:00:00.000'");
    expect(w).toContain(":id > 'row-abc.def_ghi'");
  });

  it('orders by the same pair it pages on', () => {
    // Ordering by :updated_at alone would make the :id comparison meaningless,
    // because rows sharing a timestamp could come back in any order.
    const u = new URL(buildSyncUrl('2026-08-19T00:00:00.000Z', 5_000, undefined, 'row-x'));
    expect(u.searchParams.get('$order')).toBe(':updated_at,:id');
  });

  it('still scopes to a borough while tie-breaking', () => {
    const w = new URL(buildSyncUrl('2026-08-19T00:00:00.000Z', 5_000, '1', 'row-x'))
      .searchParams.get('$where');
    expect(w).toContain("boroid = '1'");
    expect(w).toContain(":id > 'row-x'");
  });
});

describe('watermark ids as Socrata actually formats them', () => {
  // Every one of these came back from the live dataset. The guard rejected the
  // tilde form and stopped the citywide sync dead, so they are pinned here.
  it.each([
    'row-93bp-fcpm~ai3f',
    'row-dwh5~z5wr.d3tc',
    'row-xt5a_gke6~fstm',
    'row-upt5-edp6_5uxb',
  ])('accepts %s', (id) => {
    expect(() => buildSyncUrl('2026-08-01T00:00:00', 5000, '1', id)).not.toThrow();
  });

  it.each([
    "row-abc' OR '1'='1",
    'row-abc"; DROP TABLE',
    'row-abc\\x',
    ' ',
  ])('still refuses %s', (id) => {
    expect(() => buildSyncUrl('2026-08-01T00:00:00', 5000, '1', id)).toThrow(/opaque token/);
  });
});
