import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Redis } from 'ioredis';

import appConfig from '../../config/app.config.js';
import { REDIS_CLIENT } from '../redis/redis.constant.js';

@Injectable()
export class CacheService implements OnApplicationShutdown {
  private readonly logger = new Logger(CacheService.name);

  constructor(
    @Inject(REDIS_CLIENT)
    private readonly redis: Redis,
    @Inject(appConfig.KEY)
    private readonly config: ConfigType<typeof appConfig>,
  ) {}

  buildKey(organizationId: string, ...parts: string[]): string {
    return `resolve:cache:{${organizationId}}:${parts.join(':')}`;
  }

  async get<T>(organizationId: string, ...parts: string[]): Promise<T | null> {
    try {
      const raw = await this.redis.get(
        this.buildKey(organizationId, ...parts),
      );

      return raw ? (JSON.parse(raw) as T) : null;
    } catch (error) {
      this.logger.warn(
        `Cache read failed for tenant ${organizationId}: ${(error as Error).message}`,
      );
      return null;
    }
  }

  async set(
    organizationId: string,
    value: unknown,
    ...parts: string[]
  ): Promise<void> {
    // Allow callers to pass an explicit TTL as the last argument via setWithTtl.
    await this.setWithTtl(organizationId, parts, value, this.config.cacheTtlSeconds);
  }

  async setWithTtl(
    organizationId: string,
    parts: string[],
    value: unknown,
    ttlSeconds: number,
  ): Promise<void> {
    try {
      await this.redis.set(
        this.buildKey(organizationId, ...parts),
        JSON.stringify(value),
        'EX',
        ttlSeconds,
      );
    } catch (error) {
      this.logger.warn(
        `Cache write failed for tenant ${organizationId}: ${(error as Error).message}`,
      );
    }
  }

  async getOrSet<T>(
    organizationId: string,
    parts: string[],
    factory: () => Promise<T>,
    ttlSeconds: number = this.config.cacheTtlSeconds,
  ): Promise<T> {
    const cached = await this.get<T>(organizationId, ...parts);

    if (cached !== null) {
      return cached;
    }

    const value = await factory();
    await this.setWithTtl(organizationId, parts, value, ttlSeconds);
    return value;
  }

  async invalidatePrefix(
    organizationId: string,
    prefix: string,
  ): Promise<void> {
    const pattern = `${this.buildKey(organizationId, prefix)}*`;

    try {
      let cursor = '0';

      do {
        const [nextCursor, keys] = await this.redis.scan(
          cursor,
          'MATCH',
          pattern,
          'COUNT',
          100,
        );

        cursor = nextCursor;

        if (keys.length > 0) {
          await this.redis.del(...keys);
        }
      } while (cursor !== '0');
    } catch (error) {
      this.logger.warn(
        `Cache invalidation failed for tenant ${organizationId}: ${(error as Error).message}`,
      );
    }
  }

  async invalidateExact(organizationId: string, ...parts: string[]): Promise<void> {
    try {
      await this.redis.del(this.buildKey(organizationId, ...parts));
    } catch (error) {
      this.logger.warn(
        `Cache invalidation failed for tenant ${organizationId}: ${(error as Error).message}`,
      );
    }
  }

  async onApplicationShutdown(): Promise<void> {
    // Cache shares the Redis client owned by RedisService; nothing to close here.
  }
}
