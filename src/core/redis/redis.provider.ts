import { FactoryProvider } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { Redis } from 'ioredis'

import redisConfig from '../../config/redis.config.js';
import { REDIS_CLIENT } from './redis.constant.js';
import { config } from 'node:process';

export const redisProvider: FactoryProvider<Redis> = {
  provide: REDIS_CLIENT,

  inject: [redisConfig.KEY],

  useFactory: async(
    config: ConfigType<typeof redisConfig>,
  ) => {
    const client = new Redis({
      host: config.host,
      port: config.port,
      lazyConnect: true,
      connectTimeout: 5000,
      maxRetriesPerRequest: 3,
    });
    try {
         await client.connect();
         return client;
       } catch (error) {
         client.disconnect();
         throw error;
       }
  }
}
