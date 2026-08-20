import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { HttpException } from '@nestjs/common';
import { RateLimitGuard } from '../src/common/rate-limit.guard.js';

function ctx(ip: string) {
  return {
    switchToHttp: () => ({ getRequest: () => ({ ip, socket: { remoteAddress: ip } }) }),
  } as any;
}

describe('RateLimitGuard', () => {
  let guard: RateLimitGuard;

  beforeEach(() => {
    vi.useFakeTimers();
    guard = new RateLimitGuard();
  });
  afterEach(() => vi.useRealTimers());

  it('allows traffic up to the limit', () => {
    for (let i = 0; i < 60; i++) expect(guard.canActivate(ctx('1.1.1.1'))).toBe(true);
  });

  it('rejects the request past the limit with a 429', () => {
    for (let i = 0; i < 60; i++) guard.canActivate(ctx('1.1.1.1'));
    try {
      guard.canActivate(ctx('1.1.1.1'));
      throw new Error('should have thrown');
    } catch (e) {
      expect(e).toBeInstanceOf(HttpException);
      expect((e as HttpException).getStatus()).toBe(429);
      const body = (e as HttpException).getResponse() as any;
      expect(body.error.code).toBe('RATE_LIMITED');
      // The message must tell the caller when to come back.
      expect(body.error.message).toMatch(/\d+s/);
    }
  });

  it('limits each IP independently, so one abuser cannot lock everyone out', () => {
    for (let i = 0; i < 60; i++) guard.canActivate(ctx('1.1.1.1'));
    expect(() => guard.canActivate(ctx('1.1.1.1'))).toThrow();
    expect(guard.canActivate(ctx('2.2.2.2'))).toBe(true);
  });

  it('lets a blocked IP back in once the window rolls over', () => {
    for (let i = 0; i < 60; i++) guard.canActivate(ctx('1.1.1.1'));
    expect(() => guard.canActivate(ctx('1.1.1.1'))).toThrow();
    vi.advanceTimersByTime(60_001);
    expect(guard.canActivate(ctx('1.1.1.1'))).toBe(true);
  });

  it('accommodates real typing through the debounced autocomplete', () => {
    // A user typing a full address fires several debounced requests; the limit
    // must not trip during ordinary use.
    for (let i = 0; i < 12; i++) expect(guard.canActivate(ctx('3.3.3.3'))).toBe(true);
  });

  it('does not grow without bound under spoofed source addresses', () => {
    for (let i = 0; i < 10_050; i++) guard.canActivate(ctx(`10.0.${(i / 256) | 0}.${i % 256}`));
    vi.advanceTimersByTime(60_001);
    guard.canActivate(ctx('9.9.9.9'));   // triggers the sweep
    expect((guard as any).windows.size).toBeLessThan(10_050);
  });
});
