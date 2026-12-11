import { Module } from '@nestjs/common';
import { HealthController } from './health.controller.js';
import { HealthService } from './health.service.js';
import { RedisModule } from '../redis/redis.module.js';
import { ContextModule } from '../context/context.module.js';
import { RedisHealthIndicator } from './indicators/redis-health.service.js';
import { TerminusModule } from '@nestjs/terminus';

@Module({
  imports: [
    TerminusModule,
    RedisModule,
    ContextModule,
  ],
  controllers: [HealthController],
  providers: [HealthService, RedisHealthIndicator]
})
export class HealthModule {}
