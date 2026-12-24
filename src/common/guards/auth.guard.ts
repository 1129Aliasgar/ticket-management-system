import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import {
  IS_PUBLIC_KEY,
  REQUIRE_ORGANIZATION_KEY,
  type AuthenticatedRequest,
} from '../decorators/auth.decorators.js';
import { SessionService } from '../../core/session/session.service.js';
import { UsersRepository } from '../../modules/users/repositories/users-repository.service.js';
import { MembershipsRepository } from '../../modules/organizations/repositories/memberships.repository.js';
import { OrganizationsRepository } from '../../modules/organizations/repositories/organizations.repository.js';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessionService: SessionService,
    private readonly usersRepository: UsersRepository,
    private readonly membershipsRepository: MembershipsRepository,
    private readonly organizationsRepository: OrganizationsRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const isPublic =
      this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets) ===
      true;
    const requireOrganization =
      this.reflector.getAllAndOverride<boolean>(
        REQUIRE_ORGANIZATION_KEY,
        targets,
      ) === true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const sessionId = this.sessionService.getSessionIdFromCookie(request);

    if (sessionId) {
      let session = await this.sessionService.getSession(sessionId);

      if (session) {
        const user = await this.usersRepository.findById(session.userId);

        if (!user || !user.isActive) {
          await this.sessionService.destroySession(sessionId, session.userId);
          session = null;
        } else {
          session = await this.sessionService.touch(session);

          request.auth = {
            sessionId: session.sessionId,
            userId: session.userId,
            csrfToken: session.csrfToken,
            user,
            organizationId: session.organizationId,
          };
        }
      }
    }

    if (!request.auth) {
      if (isPublic) {
        return true;
      }

      throw new UnauthorizedException('Authentication required');
    }

    if (requireOrganization) {
      await this.resolveOrganization(request);
    }

    return true;
  }

  private async resolveOrganization(
    request: AuthenticatedRequest,
  ): Promise<void> {
    const organizationId = request.auth?.organizationId;

    if (!organizationId) {
      throw new ForbiddenException('No active organization selected');
    }

    const membership =
      await this.membershipsRepository.findActiveByOrganizationAndUser(
        organizationId,
        request.auth!.userId,
      );

    if (!membership) {
      throw new ForbiddenException(
        'No active membership in the selected organization',
      );
    }

    const organization =
      await this.organizationsRepository.findById(organizationId);

    if (!organization || !organization.isActive) {
      throw new ForbiddenException('Organization is inactive');
    }

    request.membership = membership;
    request.organization = organization;
  }
}
