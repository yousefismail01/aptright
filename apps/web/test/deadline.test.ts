import { describe, expect, it } from 'vitest';
import type { ViolationRecord } from '@aptright/contracts';
import { deadlineOf, formatOverrunShort, summarizeDeadlines } from '../components/report/Deadline';

const NOW = Date.parse('2026-08-20T00:00:00Z');

function v(over: Partial<ViolationRecord>): ViolationRecord {
  return {
    violationId: 1, violationClass: 'C', category: 'lead', description: 'x',
    status: 'OPEN', outcome: 'open', issuedDate: '2025-01-01', correctByDate: '2025-01-22',
    apartment: null, rentImpairing: null, sourceUrl: 'https://hpdonline.nyc.gov/x',
    ...over,
  } as ViolationRecord;
}

describe('the city clock', () => {
  it('reads a passed deadline on an open violation as overdue', () => {
    const d = deadlineOf(v({}), NOW);
    expect(d.state).toBe('overdue');
    expect(d.daysOver).toBe(575);
  });

  it('does not call a violation overdue while its window is still running', () => {
    expect(deadlineOf(v({ correctByDate: '2026-12-01' }), NOW).state).toBe('running');
  });

  it('separates fixed on time from fixed late', () => {
    expect(deadlineOf(v({ outcome: 'closedOnTime' }), NOW).state).toBe('onTime');
    expect(deadlineOf(v({ outcome: 'closedLate' }), NOW).state).toBe('late');
  });

  it('says so rather than guessing when no deadline is on file', () => {
    const d = deadlineOf(v({ correctByDate: null }), NOW);
    expect(d).toEqual({ state: 'unknown', daysOver: null });
  });

  it('summarises only what is open, and takes the median of the overruns', () => {
    const rows = [
      v({ violationId: 1, correctByDate: '2025-01-22' }),               // 576 over
      v({ violationId: 2, correctByDate: '2026-01-01' }),               // 231 over
      v({ violationId: 3, correctByDate: '2026-06-01' }),               //  80 over
      v({ violationId: 4, outcome: 'closedLate' }),                     // closed, ignored
      v({ violationId: 5, correctByDate: '2027-01-01' }),               // still running
    ];
    const s = summarizeDeadlines(rows, NOW);
    expect(s.open).toBe(4);
    expect(s.overdue).toBe(3);
    expect(s.medianDays).toBe(231);
  });

  it('reports nothing overdue when nothing is', () => {
    const s = summarizeDeadlines([v({ correctByDate: '2027-01-01' })], NOW);
    expect(s).toMatchObject({ overdue: 0, medianDays: null });
  });

  it('keeps the table label on one line', () => {
    expect(formatOverrunShort(12)).toBe('12d over');
    expect(formatOverrunShort(200)).toBe('7mo over');
    expect(formatOverrunShort(900)).toBe('2.5y over');
    for (const d of [1, 44, 45, 729, 730, 5000]) {
      expect(formatOverrunShort(d).length).toBeLessThanOrEqual(9);
    }
  });
});
