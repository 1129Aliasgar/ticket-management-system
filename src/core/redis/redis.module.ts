import { Module } from '@nestjs/common';
import { redisProvider } from './redis.provider.js';
import { RedisService } from './redis.service.js';
import { REDIS_CLIENT } from './redis.constant.js';

@Module({
  providers: [redisProvider , RedisService],
  exports: [RedisService , REDIS_CLIENT]
})
export class RedisModule {}
