import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import {
  PERMISSIONS_KEY,
  type AuthenticatedRequest,
} from '../decorators/auth.decorators.js';
import { Permission, roleHasPermissions } from '../authz/roles.js';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const permissions = this.reflector.getAllAndOverride<Permission[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!permissions || permissions.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    if (!request.auth) {
      throw new UnauthorizedException('Authentication required');
    }

    if (!request.membership) {
      throw new ForbiddenException(
        'No active membership in the selected organization',
      );
    }

    if (!roleHasPermissions(request.membership.role, permissions)) {
      throw new ForbiddenException('Insufficient permissions');
    }

    return true;
  }
}
