import {
  Module,
  NestModule,
  MiddlewareConsumer,
  RequestMethod,
} from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';

import appConfig from './config/app.config.js';
import databaseConfig from './config/database.config.js';
import redisConfig from './config/redis.config.js';
import { validateEnv } from './config/env.validation.js';

import { CacheModule } from './core/cache/cache.module.js';
import { ContextModule } from './core/context/context.module.js';
import { DatabaseModule } from './core/database/database.module.js';
import { HealthModule } from './core/health/health.module.js';
import { LoggerModule } from './core/logger/logger.module.js';
import { RateLimitModule } from './core/rate-limit/rate-limit.module.js';
import { RedisModule } from './core/redis/redis.module.js';
import { SessionModule } from './core/session/session.module.js';

import { GlobalExceptionFilter } from './common/filters/global-exception.filter.js';
import { ResponseInterceptor } from './common/interceptors/response.interceptor.js';
import { SecurityHeadersMiddleware } from './common/middleware/security-headers.middleware.js';

import { AnalyticsModule } from './modules/analytics/analytics.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CategoriesModule } from './modules/categories/categories.module.js';
import { CommentsModule } from './modules/comments/comments.module.js';
import { DepartmentsModule } from './modules/departments/departments.module.js';
import { OrganizationsModule } from './modules/organizations/organizations.module.js';
import { TicketsModule } from './modules/tickets/tickets.module.js';
import { UsersModule } from './modules/users/users.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      load: [appConfig, databaseConfig, redisConfig],
      validate: validateEnv,
    }),
    RedisModule,
    DatabaseModule,
    CacheModule,
    SessionModule,
    ContextModule,
    LoggerModule,
    HealthModule,
    RateLimitModule,
    UsersModule,
    AuditModule,
    OrganizationsModule,
    DepartmentsModule,
    CategoriesModule,
    TicketsModule,
    CommentsModule,
    AnalyticsModule,
    AuthModule,
  ],
  providers: [
    {
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: ResponseInterceptor,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(SecurityHeadersMiddleware).forRoutes({
      path: '{*path}',
      method: RequestMethod.ALL,
    });
  }
}
