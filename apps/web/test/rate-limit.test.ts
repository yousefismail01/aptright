import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { rateLimit } from '../lib/rate-limit';

function req(ip: string) {
  return new Request('http://localhost/api/report', {
    headers: { 'x-forwarded-for': ip },
  });
}

describe('rateLimit', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Instance-local state lives on globalThis so warm reuse keeps it; clear it
    // between tests.
    (globalThis as any).aptrightRl = new Map();
  });
  afterEach(() => vi.useRealTimers());

  it('allows traffic up to the limit', () => {
    for (let i = 0; i < 60; i++) expect(rateLimit(req('1.1.1.1'))).toBeNull();
  });

  it('returns a 429 with a retry hint past the limit', async () => {
    for (let i = 0; i < 60; i++) rateLimit(req('1.1.1.1'));
    const res = rateLimit(req('1.1.1.1'));
    expect(res).not.toBeNull();
    expect(res!.status).toBe(429);
    expect(res!.headers.get('retry-after')).toMatch(/^\d+$/);
    const body = await res!.json();
    expect(body.error.code).toBe('RATE_LIMITED');
  });

  it('limits each IP independently, so one abuser cannot lock everyone out', () => {
    for (let i = 0; i < 60; i++) rateLimit(req('1.1.1.1'));
    expect(rateLimit(req('1.1.1.1'))).not.toBeNull();
    expect(rateLimit(req('2.2.2.2'))).toBeNull();
  });

  it('lets a blocked IP back in once the window rolls over', () => {
    for (let i = 0; i < 60; i++) rateLimit(req('1.1.1.1'));
    expect(rateLimit(req('1.1.1.1'))).not.toBeNull();
    vi.advanceTimersByTime(60_001);
    expect(rateLimit(req('1.1.1.1'))).toBeNull();
  });

  it('accommodates real typing through the debounced autocomplete', () => {
    for (let i = 0; i < 12; i++) expect(rateLimit(req('3.3.3.3'))).toBeNull();
  });

  it('does not grow without bound under spoofed source addresses', () => {
    for (let i = 0; i < 10_050; i++) rateLimit(req(`10.0.${(i / 256) | 0}.${i % 256}`));
    vi.advanceTimersByTime(60_001);
    rateLimit(req('9.9.9.9')); // triggers the sweep
    expect((globalThis as any).aptrightRl.size).toBeLessThan(10_050);
  });

  it('falls back to a stable key when no client IP header is present', () => {
    const bare = new Request('http://localhost/api/report');
    expect(rateLimit(bare)).toBeNull();
  });
});
