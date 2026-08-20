import {
  CanActivate, ExecutionContext, Injectable, HttpException, HttpStatus,
} from '@nestjs/common';
import type { Request } from 'express';

/**
 * Fixed-window per-IP rate limit.
 *
 * WHY THIS EXISTS: proxying NYC GeoSearch through our API (rather than calling
 * it from the browser) is only worth doing if we actually protect it. Without a
 * limit we are an open, anonymous proxy in front of a free government service
 * that has no key and no quota of its own -- the fastest way to get our egress
 * IP blocked and take address search down for every user.
 *
 * Deliberately in-process: Phase 0 runs a single API instance, and an in-memory
 * counter has no infrastructure cost and cannot fail open when Redis is down.
 * IT DOES NOT SURVIVE A RESTART OR SPAN INSTANCES -- move it to Redis (INCR
 * plus EXPIRE on the same key) before running more than one replica, or the
 * effective limit becomes the per-instance limit times the replica count.
 */
interface Window { count: number; resetAt: number }

@Injectable()
export class RateLimitGuard implements CanActivate {
  /** Requests allowed per IP per window. Autocomplete fires on every keystroke
   *  (debounced to 250ms), so this has to accommodate real typing, not one
   *  request per search. */
  private static readonly LIMIT = 60;
  private static readonly WINDOW_MS = 60_000;
  /** Bound the map so a flood of spoofed IPs cannot exhaust memory. */
  private static readonly MAX_TRACKED_IPS = 10_000;

  private readonly windows = new Map<string, Window>();

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const key = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    const now = Date.now();

    if (this.windows.size > RateLimitGuard.MAX_TRACKED_IPS) this.sweep(now);

    const win = this.windows.get(key);
    if (!win || now >= win.resetAt) {
      this.windows.set(key, { count: 1, resetAt: now + RateLimitGuard.WINDOW_MS });
      return true;
    }

    win.count += 1;
    if (win.count > RateLimitGuard.LIMIT) {
      const retryAfter = Math.ceil((win.resetAt - now) / 1000);
      throw new HttpException(
        {
          ok: false,
          error: {
            code: 'RATE_LIMITED',
            message: `Too many requests. Please try again in ${retryAfter}s.`,
          },
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }

  /** Drop expired windows; only runs when the map grows past the cap. */
  private sweep(now: number): void {
    for (const [k, w] of this.windows) if (now >= w.resetAt) this.windows.delete(k);
  }
}
