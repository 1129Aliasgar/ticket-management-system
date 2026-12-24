import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle, seconds } from '@nestjs/throttler';
import type { IncomingMessage, ServerResponse } from 'node:http';

import {
  CurrentAuth,
  Public,
} from '../../common/decorators/auth.decorators.js';
import type { AuthContext } from '../../common/interfaces/auth-context.interface.js';
import { SessionService } from '../../core/session/session.service.js';
import { UserResponseDto } from '../users/dto/user-response.dto.js';
import { AuthService } from './auth.service.js';
import { RegisterDto } from './dto/register.dto.js';
import {
  AuthSessionResponseDto,
  ChangePasswordDto,
  ChangePasswordResponseDto,
  LoginDto,
  MessageResponseDto,
} from './dto/auth.dto.js';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly sessionService: SessionService,
  ) {}

  @Post('register')
  @Public()
  @Throttle({
    default: {
      limit: 10,
      ttl: seconds(60),
      blockDuration: seconds(60),
    },
  })
  @ApiOperation({
    summary: 'Register a new user account',
    description:
      'Creates a user with an Argon2id password hash. Does not create a session or set a cookie; call POST /auth/login afterwards.',
    security: [],
  })
  @ApiCreatedResponse({ type: UserResponseDto })
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('login')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({
    default: {
      limit: 20,
      ttl: seconds(60),
      blockDuration: seconds(60),
    },
  })
  @ApiOperation({
    summary: 'Authenticate and start a Redis-backed session',
    description:
      'Verifies credentials, rotates any existing session ID, sets the HttpOnly session cookie, and returns the session-bound CSRF token. Invalid credentials always return the same generic 401 message.',
    security: [],
  })
  @ApiOkResponse({ type: AuthSessionResponseDto })
  async login(
    @Body() dto: LoginDto,
    @Req() req: IncomingMessage,
    @Res({ passthrough: true }) res: ServerResponse,
  ): Promise<AuthSessionResponseDto> {
    const existingSessionId = this.sessionService.getSessionIdFromCookie(req);
    const result = await this.authService.login(dto, existingSessionId);

    this.sessionService.attachSessionCookie(res, result.sessionId);

    return {
      user: result.user,
      activeOrganizationId: result.activeOrganizationId,
      csrfToken: result.csrfToken,
    };
  }

  @Get('me')
  @ApiCookieAuth('resolve_sid')
  @ApiOperation({
    summary: 'Get the current authenticated user and session metadata',
  })
  @ApiOkResponse({ type: AuthSessionResponseDto })
  me(@CurrentAuth() auth: AuthContext) {
    return this.authService.getMe(auth);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('resolve_sid')
  @ApiOperation({
    summary: 'Revoke the current session and clear the cookie',
  })
  @ApiOkResponse({ type: MessageResponseDto })
  async logout(
    @CurrentAuth() auth: AuthContext,
    @Res({ passthrough: true }) res: ServerResponse,
  ): Promise<MessageResponseDto> {
    await this.authService.logout(auth.sessionId, auth.userId);
    this.sessionService.clearSessionCookie(res);
    return { message: 'Logged out successfully' };
  }

  @Patch('change-password')
  @ApiCookieAuth('resolve_sid')
  @Throttle({
    default: {
      limit: 10,
      ttl: seconds(60),
      blockDuration: seconds(60),
    },
  })
  @ApiOperation({
    summary: 'Change the current user password',
    description:
      'Verifies the current password, stores the new Argon2id hash, rotates the current session ID and CSRF token, and revokes every other session.',
  })
  @ApiOkResponse({ type: ChangePasswordResponseDto })
  async changePassword(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) res: ServerResponse,
  ): Promise<ChangePasswordResponseDto> {
    const result = await this.authService.changePassword(auth, dto);
    this.sessionService.attachSessionCookie(res, result.sessionId);

    return {
      message: result.message,
      csrfToken: result.csrfToken,
    };
  }
}
