import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { Role } from '../../common/authz/roles.js';
import type { AuthContext } from '../../common/interfaces/auth-context.interface.js';
import { assertMongoId, normalizeEmail } from '../../common/utils/mongo-id.util.js';
import { CacheService } from '../../core/cache/cache.service.js';
import { SessionService } from '../../core/session/session.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AuditAction } from '../audit/schemas/audit-log.schema.js';
import { UsersRepository } from '../users/repositories/users-repository.service.js';
import type { UserEntity } from '../users/schemas/user.schema.js';
import { MembershipsRepository } from './repositories/memberships.repository.js';
import { OrganizationsRepository } from './repositories/organizations.repository.js';
import type {
  AddOrganizationMemberDto,
  UpdateMemberRoleDto,
} from './dto/membership.dto.js';
import type { MembershipEntity } from './schemas/membership.schema.js';
import type { OrganizationEntity } from './schemas/organization.schema.js';
import {
  MemberResponseDto,
} from './dto/organization-response.dto.js';

@Injectable()
export class MembershipsService {
  constructor(
    private readonly membershipsRepository: MembershipsRepository,
    private readonly organizationsRepository: OrganizationsRepository,
    private readonly usersRepository: UsersRepository,
    private readonly sessionService: SessionService,
    private readonly cacheService: CacheService,
    private readonly auditService: AuditService,
  ) {}

  async listMembers(
    organizationId: string,
    auth: AuthContext,
    includeInactive: boolean,
  ): Promise<MemberResponseDto[]> {
    assertMongoId(organizationId, 'organization ID');

    const { membership: actor } = await this.requireOrganizationAccess(
      organizationId,
      auth.userId,
      [Role.OWNER, Role.ADMIN, Role.AGENT],
      false,
    );

    if (includeInactive && actor.role === Role.AGENT) {
      throw new ForbiddenException('Insufficient permissions');
    }

    const memberships = await this.membershipsRepository.findByOrganization(
      organizationId,
      includeInactive,
    );
    const userMap = await this.loadUserMap(memberships);

    return memberships
      .filter((membership) => userMap.has(membership.userId.toString()))
      .map((membership) =>
        MemberResponseDto.from(
          membership,
          userMap.get(membership.userId.toString())!,
        ),
      );
  }

  async addMember(
    organizationId: string,
    auth: AuthContext,
    dto: AddOrganizationMemberDto,
  ): Promise<MemberResponseDto> {
    assertMongoId(organizationId, 'organization ID');

    const { membership: actor } = await this.requireOrganizationAccess(
      organizationId,
      auth.userId,
      [Role.OWNER, Role.ADMIN],
      true,
    );

    if (actor.role !== Role.OWNER && dto.role !== Role.AGENT && dto.role !== Role.CUSTOMER) {
      throw new ForbiddenException(
        'Admins can only add members with the AGENT or CUSTOMER role',
      );
    }

    const user = await this.usersRepository.findByEmail(normalizeEmail(dto.email));

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (!user.isActive) {
      throw new BadRequestException('User account is inactive');
    }

    const existing = await this.membershipsRepository.findByOrganizationAndUser(
      organizationId,
      user._id.toString(),
    );

    if (existing) {
      if (existing.isActive) {
        throw new ConflictException('User is already a member of this organization');
      }

      if (
        actor.role === Role.ADMIN &&
        (existing.role === Role.OWNER || existing.role === Role.ADMIN)
      ) {
        throw new ForbiddenException('Admins cannot manage owners or admins');
      }

      const reactivated = await this.membershipsRepository.reactivate(
        existing._id.toString(),
        dto.role,
      );

      if (!reactivated) {
        throw new NotFoundException('Member not found');
      }

      await this.invalidateDepartmentCache(organizationId);

      await this.auditService.record({
        organizationId,
        actorId: auth.userId,
        action: AuditAction.MEMBERSHIP_REACTIVATED,
        resourceType: 'membership',
        resourceId: reactivated._id.toString(),
        changes: {
          userId: user._id.toString(),
          before: { role: existing.role, isActive: false },
          after: { role: reactivated.role, isActive: true },
        },
      });

      return MemberResponseDto.from(reactivated, user);
    }

    try {
      const created = await this.membershipsRepository.create({
        organizationId,
        userId: user._id.toString(),
        role: dto.role,
      });

      await this.invalidateDepartmentCache(organizationId);

      await this.auditService.record({
        organizationId,
        actorId: auth.userId,
        action: AuditAction.MEMBERSHIP_ADDED,
        resourceType: 'membership',
        resourceId: created._id.toString(),
        changes: {
          userId: user._id.toString(),
          email: user.email,
          role: created.role,
        },
      });

      return MemberResponseDto.from(created, user);
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: number }).code === 11000
      ) {
        throw new ConflictException('User is already a member of this organization');
      }

      throw error;
    }
  }

  async changeRole(
    organizationId: string,
    memberId: string,
    auth: AuthContext,
    dto: UpdateMemberRoleDto,
  ): Promise<MemberResponseDto> {
    assertMongoId(organizationId, 'organization ID');
    assertMongoId(memberId, 'member ID');

    const { membership: actor } = await this.requireOrganizationAccess(
      organizationId,
      auth.userId,
      [Role.OWNER, Role.ADMIN],
      true,
    );

    const target = await this.membershipsRepository.findByIdInOrganization(
      memberId,
      organizationId,
    );

    if (!target || !target.isActive) {
      throw new NotFoundException('Member not found');
    }

    const targetUserId = target.userId.toString();

    if (targetUserId === auth.userId) {
      throw new BadRequestException('You cannot change your own role');
    }

    if (target.role === dto.role) {
      const user = await this.usersRepository.findById(targetUserId);
      if (!user) throw new NotFoundException('Member user not found');
      return MemberResponseDto.from(target, user);
    }

    if (actor.role === Role.ADMIN) {
      if (target.role === Role.OWNER || target.role === Role.ADMIN) {
        throw new ForbiddenException('Admins cannot manage owners or admins');
      }

      if (dto.role === Role.OWNER || dto.role === Role.ADMIN) {
        throw new ForbiddenException(
          'Admins can only change roles between AGENT and CUSTOMER',
        );
      }
    }

    if (target.role === Role.OWNER && dto.role !== Role.OWNER) {
      const ownerCount = await this.membershipsRepository.countActiveOwners(
        organizationId,
      );

      if (ownerCount <= 1) {
        throw new BadRequestException(
          'Organization must have at least one active owner',
        );
      }
    }

    const updated = await this.membershipsRepository.updateRole(
      memberId,
      dto.role,
      dto.role === Role.CUSTOMER,
    );

    if (!updated) {
      throw new NotFoundException('Member not found');
    }

    await this.invalidateDepartmentCache(organizationId);

    await this.auditService.record({
      organizationId,
      actorId: auth.userId,
      action: AuditAction.MEMBERSHIP_ROLE_CHANGED,
      resourceType: 'membership',
      resourceId: memberId,
      changes: {
        userId: targetUserId,
        before: { role: target.role },
        after: { role: dto.role },
      },
    });

    const user = await this.usersRepository.findById(targetUserId);

    if (!user) {
      throw new NotFoundException('Member user not found');
    }

    return MemberResponseDto.from(updated, user);
  }

  async removeMember(
    organizationId: string,
    memberId: string,
    auth: AuthContext,
  ): Promise<MemberResponseDto> {
    assertMongoId(organizationId, 'organization ID');
    assertMongoId(memberId, 'member ID');

    const { membership: actor } = await this.requireOrganizationAccess(
      organizationId,
      auth.userId,
      [Role.OWNER, Role.ADMIN],
      true,
    );

    const target = await this.membershipsRepository.findByIdInOrganization(
      memberId,
      organizationId,
    );

    if (!target || !target.isActive) {
      throw new NotFoundException('Member not found');
    }

    const targetUserId = target.userId.toString();

    if (targetUserId === auth.userId) {
      throw new BadRequestException('You cannot remove your own membership');
    }

    if (
      actor.role === Role.ADMIN &&
      (target.role === Role.OWNER || target.role === Role.ADMIN)
    ) {
      throw new ForbiddenException('Admins cannot manage owners or admins');
    }

    if (target.role === Role.OWNER) {
      const ownerCount = await this.membershipsRepository.countActiveOwners(
        organizationId,
      );

      if (ownerCount <= 1) {
        throw new BadRequestException(
          'Organization must have at least one active owner',
        );
      }
    }

    const deactivated = await this.membershipsRepository.deactivate(memberId);

    if (!deactivated) {
      throw new NotFoundException('Member not found');
    }

    await this.invalidateDepartmentCache(organizationId);
    await this.sessionService.clearActiveOrganizationForUser(
      targetUserId,
      organizationId,
    );

    await this.auditService.record({
      organizationId,
      actorId: auth.userId,
      action: AuditAction.MEMBERSHIP_DEACTIVATED,
      resourceType: 'membership',
      resourceId: memberId,
      changes: {
        userId: targetUserId,
        before: { role: target.role, isActive: true },
        after: { role: target.role, isActive: false },
      },
    });

    const user = await this.usersRepository.findById(targetUserId);

    if (!user) {
      throw new NotFoundException('Member user not found');
    }

    return MemberResponseDto.from(deactivated, user);
  }

  private async requireOrganizationAccess(
    organizationId: string,
    userId: string,
    allowedRoles: Role[],
    requireActiveOrganization: boolean,
  ): Promise<{ organization: OrganizationEntity; membership: MembershipEntity }> {
    const organization =
      await this.organizationsRepository.findById(organizationId);

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    const membership =
      await this.membershipsRepository.findActiveByOrganizationAndUser(
        organizationId,
        userId,
      );

    if (!membership) {
      throw new ForbiddenException(
        'You do not have access to this organization',
      );
    }

    if (requireActiveOrganization && !organization.isActive) {
      throw new ForbiddenException('Organization is inactive');
    }

    if (!allowedRoles.includes(membership.role)) {
      throw new ForbiddenException('Insufficient permissions');
    }

    return { organization, membership };
  }

  private async loadUserMap(
    memberships: MembershipEntity[],
  ): Promise<Map<string, UserEntity>> {
    const ids = [
      ...new Set(memberships.map((membership) => membership.userId.toString())),
    ];
    const users = await this.usersRepository.findByIds(ids);
    return new Map(users.map((user) => [user._id.toString(), user]));
  }

  private async invalidateDepartmentCache(
    organizationId: string,
  ): Promise<void> {
    await this.cacheService.invalidatePrefix(organizationId, 'departments:');
    await this.cacheService.invalidatePrefix(organizationId, 'analytics:');
  }
}
