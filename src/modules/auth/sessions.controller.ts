import {
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Res,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { ServerResponse } from 'node:http';

import {
  CurrentAuth,
} from '../../common/decorators/auth.decorators.js';
import type { AuthContext } from '../../common/interfaces/auth-context.interface.js';
import { SessionService } from '../../core/session/session.service.js';
import {
  RevokeAllSessionsResponseDto,
  RevokeSessionResponseDto,
  SessionResponseDto,
} from '../auth/dto/auth.dto.js';

@ApiTags('Sessions')
@ApiCookieAuth('resolve_sid')
@Controller('sessions')
export class SessionsController {
  constructor(private readonly sessionService: SessionService) {}

  @Get()
  @ApiOperation({
    summary: 'List active sessions for the current user',
    description:
      'Reads the Redis session store for the authenticated user. Session IDs returned here can be used with DELETE /sessions/:id.',
  })
  @ApiOkResponse({ type: SessionResponseDto, isArray: true })
  async list(@CurrentAuth() auth: AuthContext): Promise<SessionResponseDto[]> {
    const sessions = await this.sessionService.listSessions(auth.userId);

    return sessions.map((session) => ({
      id: session.sessionId,
      current: session.sessionId === auth.sessionId,
      activeOrganizationId: session.organizationId,
      createdAt: new Date(session.createdAt),
      lastUsedAt: new Date(session.lastUsedAt),
      expiresAt: new Date(session.expiresAt),
    }));
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Revoke one of the current user sessions' })
  @ApiOkResponse({ type: RevokeSessionResponseDto })
  async revoke(
    @Param('id') id: string,
    @CurrentAuth() auth: AuthContext,
    @Res({ passthrough: true }) res: ServerResponse,
  ): Promise<RevokeSessionResponseDto> {
    const revoked = await this.sessionService.revokeOwnedSession(
      auth.userId,
      id,
    );

    if (!revoked) {
      throw new NotFoundException('Session not found');
    }

    const currentSessionRevoked = id === auth.sessionId;

    if (currentSessionRevoked) {
      this.sessionService.clearSessionCookie(res);
    }

    return {
      message: 'Session revoked successfully',
      sessionId: id,
      currentSessionRevoked,
    };
  }

  @Delete()
  @ApiOperation({
    summary: 'Revoke all sessions for the current user',
    description:
      'Deletes every session in Redis for the current user, including the current one, and clears the session cookie.',
  })
  @ApiOkResponse({ type: RevokeAllSessionsResponseDto })
  async revokeAll(
    @CurrentAuth() auth: AuthContext,
    @Res({ passthrough: true }) res: ServerResponse,
  ): Promise<RevokeAllSessionsResponseDto> {
    const revokedCount = await this.sessionService.revokeAllSessions(
      auth.userId,
    );
    this.sessionService.clearSessionCookie(res);

    return {
      message: 'All sessions revoked successfully',
      revokedCount,
    };
  }
}
