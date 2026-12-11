import { Injectable } from '@nestjs/common';
import { HealthIndicatorService } from '@nestjs/terminus';

import { RedisService } from '../../redis/redis.service.js';

@Injectable()
export class RedisHealthIndicator {
  constructor(
    private readonly healthIndicatorService: HealthIndicatorService,
    private readonly redisService: RedisService,
  ) {}

  async isHealthy(key: string) {
    const indicator = this.healthIndicatorService.check(key);

    try {
      const result = await this.pingWithTimeout(1000);

      if (result !== 'PONG') {
        return indicator.down({
          message: 'Unexpected Redis response',
        });
      }

      return indicator.up();
    } catch {
      return indicator.down({
        message: 'Redis unavailable',
      });
    }
  }

  private async pingWithTimeout(timeoutMs: number): Promise<string> {
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      return await Promise.race([
        this.redisService.ping(),

        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(new Error('Redis health check timed out'));
          }, timeoutMs);
        }),
      ]);
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  }
}
