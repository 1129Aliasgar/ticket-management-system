import { Body, Controller, Post } from '@nestjs/common';

import { Throttle, seconds } from '@nestjs/throttler';

import { AuthService } from './auth.service.js';
import { RegisterDto } from './dto/register.dto.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @Throttle({
    default: {
      limit: 5,
      ttl: seconds(60),
      blockDuration: seconds(60),
    },
  })
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }
}
