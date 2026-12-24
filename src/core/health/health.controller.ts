import { Controller, Get } from '@nestjs/common';
import { HealthCheck } from '@nestjs/terminus';
import { seconds, SkipThrottle, Throttle } from '@nestjs/throttler';

import { HealthService } from './health.service.js';

import { SkipResponseTransform } from '../../common/decorators/skip-response-transform.decorator.js';
import { Public } from '../../common/decorators/auth.decorators.js';

@Controller('health')
@Public()
@SkipResponseTransform()
@SkipThrottle()
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get('live')
  live() {
    return this.healthService.liveness();
  }

  @Get('ready')
  @HealthCheck()
  ready() {
    return this.healthService.readiness();
  }
}
