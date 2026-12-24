import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import {
  ROLES_KEY,
  type AuthenticatedRequest,
} from '../decorators/auth.decorators.js';
import { Role } from '../authz/roles.js';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!roles || roles.length === 0) {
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

    if (!roles.includes(request.membership.role)) {
      throw new ForbiddenException('Insufficient permissions');
    }

    return true;
  }
}
