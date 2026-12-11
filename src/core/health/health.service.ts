import { Injectable } from '@nestjs/common';

import { HealthCheckService, MongooseHealthIndicator } from '@nestjs/terminus';

import { RedisHealthIndicator } from './indicators/redis-health.service.js';

@Injectable()
export class HealthService {
  constructor(
    private readonly health: HealthCheckService,
    private readonly mongoose: MongooseHealthIndicator,
    private readonly redis: RedisHealthIndicator,
  ) {}

  liveness() {
    return {
      status: 'ok',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    };
  }

  readiness() {
    return this.health.check([
      () =>
        this.mongoose.pingCheck('mongodb', {
          timeout: 1000,
        }),

      () => this.redis.isHealthy('redis'),
    ]);
  }
}
