import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule, ThrottlerGuard, seconds } from '@nestjs/throttler';
import type { ThrottlerModuleOptions } from '@nestjs/throttler';
import type { IncomingMessage } from 'node:http';
import { RedisModule } from '../redis/redis.module.js';
import { RedisService } from '../redis/redis.service.js';
import { RedisThrottlerStorageService } from './redis-throttler-storage.service.js';

@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      imports: [RedisModule],

      inject: [RedisService],

      useFactory: (
        redisService: RedisService,
      ): ThrottlerModuleOptions => ({
        throttlers: [
          {
            name: 'default',
            ttl: seconds(60),
            limit: 300,
            blockDuration: seconds(60),
          },
        ],
      
        storage: new RedisThrottlerStorageService(redisService),
      
        getTracker: (request) => {
          const req = request as IncomingMessage;
      
          return req.socket?.remoteAddress ?? 'unknown';
        },
      }),
    }),
  ],

  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class RateLimitModule {}
