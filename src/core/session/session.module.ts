import { Global, Module } from '@nestjs/common';
import { RedisModule } from '../redis/redis.module.js';
import { SessionService } from './session.service.js';

@Global()
@Module({
  imports: [RedisModule],
  providers: [SessionService],
  exports: [SessionService],
})
export class SessionModule {}
