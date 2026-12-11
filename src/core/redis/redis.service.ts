import {
  Inject,
  Injectable,
  OnApplicationShutdown,
} from '@nestjs/common';

import { Redis } from 'ioredis';
import { REDIS_CLIENT } from './redis.constant.js';

@Injectable()
export class RedisService implements OnApplicationShutdown {
  constructor(
    @Inject(REDIS_CLIENT)
    private readonly client: Redis,
  ) {}

  getClient(): Redis {
    return this.client;
  }

  async ping(): Promise<string> {
    return this.client.ping();
  }

  async onApplicationShutdown(): Promise<void> {
    try {
      await this.client.quit();
    } finally {
      this.client.disconnect();
    }
  }
}