import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

/**
 * Redis wrapper that degrades to a no-op when Redis is unavailable.
 * A cache outage should slow the product down, not take it down.
 */
@Injectable()
export class CacheService implements OnModuleDestroy {
  private readonly log = new Logger(CacheService.name);
  private readonly redis = new Redis(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379', {
    maxRetriesPerRequest: 1,
    lazyConnect: true,
    retryStrategy: (times) => Math.min(times * 200, 5_000),
  });
  private healthy = false;

  constructor() {
    this.redis.on('error', (e) => {
      if (this.healthy) this.log.warn(`redis unavailable, serving uncached: ${e.message}`);
      this.healthy = false;
    });
    this.redis.on('ready', () => { this.healthy = true; });
    this.redis.connect().catch(() => { /* handled by 'error' */ });
  }

  async get<T>(key: string): Promise<T | null> {
    if (!this.healthy) return null;
    try {
      const raw = await this.redis.get(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  async set(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    if (!this.healthy) return;
    try {
      await this.redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch { /* cache writes are best-effort */ }
  }

  async onModuleDestroy() {
    await this.redis.quit().catch(() => undefined);
  }
}
