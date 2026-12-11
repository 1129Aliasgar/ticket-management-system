import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';

import type { ThrottlerStorage } from '@nestjs/throttler';

import { RedisService } from '../redis/redis.service.js';

import { RATE_LIMIT_SCRIPT } from './scripts/rate-limit.script.js';

@Injectable()
export class RedisThrottlerStorageService implements ThrottlerStorage {
  private readonly logger = new Logger(RedisThrottlerStorageService.name);

  constructor(private readonly redisService: RedisService) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ) {
    const prefix = `resolve:rate-limit:{${throttlerName}:${key}}`;

    const counterKey = `${prefix}:counter`;
    const blockKey = `${prefix}:block`;

    const client = this.redisService.getClient();

    try {
      if (client.status !== 'ready') {
        throw new Error('Redis is not ready');
      }

      const result = (await client.eval(
        RATE_LIMIT_SCRIPT,
        2,
        counterKey,
        blockKey,
        ttl,
        limit,
        blockDuration,
      )) as [number, number, number, number];

      const [totalHits, timeToExpire, isBlocked, timeToBlockExpire] = result;

      return {
        totalHits,
        timeToExpire: Math.ceil(Math.max(0, timeToExpire) / 1000),
        isBlocked: isBlocked === 1,
        timeToBlockExpire: Math.ceil(Math.max(0, timeToBlockExpire) / 1000),
      };
    } catch (error) {
      this.logger.error(error);

      throw new ServiceUnavailableException(
        'Rate limiting service unavailable',
      );
    }
  }
}
