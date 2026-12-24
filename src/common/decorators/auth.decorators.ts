import {
  createParamDecorator,
  SetMetadata,
  type ExecutionContext,
} from '@nestjs/common';
import type { IncomingMessage } from 'node:http';
import type { Role, Permission } from '../authz/roles.js';
import type {
  ActorContext,
  AuthContext,
  MembershipContext,
} from '../interfaces/auth-context.interface.js';
import type { Entity } from '../interfaces/auth-context.interface.js';
import type { Membership } from '../../modules/organizations/schemas/membership.schema.js';
import type { Organization } from '../../modules/organizations/schemas/organization.schema.js';

export const IS_PUBLIC_KEY = 'isPublic';
export const ROLES_KEY = 'roles';
export const PERMISSIONS_KEY = 'permissions';
export const REQUIRE_ORGANIZATION_KEY = 'requireOrganization';

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

export const Permissions = (...permissions: Permission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

export const RequireOrganization = () =>
  SetMetadata(REQUIRE_ORGANIZATION_KEY, true);

export interface AuthenticatedRequest extends IncomingMessage {
  cookies?: Record<string, string>;
  auth?: AuthContext;
  membership?: Entity<Membership>;
  organization?: Entity<Organization>;
}

export const CurrentAuth = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthContext => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    return request.auth!;
  },
);

export const CurrentMembership = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): MembershipContext => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    return {
      membership: request.membership!,
      organization: request.organization!,
    };
  },
);

export const CurrentOrganization = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Entity<Organization> => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    return request.organization!;
  },
);

export const CurrentActor = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): ActorContext => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();

    return {
      userId: request.auth!.userId,
      sessionId: request.auth!.sessionId,
      role: request.membership!.role,
      organizationId: request.membership!.organizationId.toString(),
    };
  },
);
