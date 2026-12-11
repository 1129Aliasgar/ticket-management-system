import { Module } from '@nestjs/common';
import { AppLogger } from './logger.service.js';
import { pinoProvider } from './pino.js';
import { ContextModule } from '../context/context.module.js';

@Module({
  imports: [ContextModule],
  providers: [AppLogger, pinoProvider],
  exports: [AppLogger]
})
export class LoggerModule {}
