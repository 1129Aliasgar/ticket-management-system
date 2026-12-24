import { NestFactory } from '@nestjs/core';
import { NestNodeApplication, NodeAdapter } from '@nestjs/platform-node';
import { ConfigType } from '@nestjs/config';
import { RequestMethod, ValidationPipe } from '@nestjs/common';

import { AppLogger } from './core/logger/logger.service.js';
import { AppModule } from './app.module.js';
import appConfig from './config/app.config.js';
import { setupSwagger } from './core/swagger/swagger.js';

async function bootstrap() {
  const app = await NestFactory.create<NestNodeApplication>(
    AppModule,
    new NodeAdapter(),
    { bufferLogs: true },
  );

  const config = app.get<ConfigType<typeof appConfig>>(appConfig.KEY);

  app.useLogger(app.get(AppLogger));
  app.enableShutdownHooks();

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      forbidUnknownValues: true,
      validationError: {
        target: false,
        value: false,
      },
      transformOptions: {
        enableImplicitConversion: false,
      },
    }),
  );

  app.enableCors({
    origin: config.corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'],
    allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600,
  });

  app.useBodyParser('json', {
    limit: config.bodyLimit,
  });

  app.useBodyParser('urlencoded', {
    limit: config.bodyLimit,
    extended: false,
  });

  app.setGlobalPrefix('api/v1', {
    exclude: [
      { path: 'health/live', method: RequestMethod.GET },
      { path: 'health/ready', method: RequestMethod.GET },
    ],
  });

  if (config.swaggerEnabled) {
    setupSwagger(app, config.sessionCookieName);
  }

  await app.listen(config.port);
}
await bootstrap();
