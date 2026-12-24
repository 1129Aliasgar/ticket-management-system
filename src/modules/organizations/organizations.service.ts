import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';

import { Role } from '../../common/authz/roles.js';
import {
  DEFAULT_ORGANIZATION_SETTINGS,
  type Organization,
  type OrganizationEntity,
  type OrganizationSettings,
} from './schemas/organization.schema.js';
import type { MembershipEntity } from './schemas/membership.schema.js';
import { OrganizationsRepository } from './repositories/organizations.repository.js';
import { MembershipsRepository } from './repositories/memberships.repository.js';
import { CacheService } from '../../core/cache/cache.service.js';
import { SessionService } from '../../core/session/session.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AuditAction } from '../audit/schemas/audit-log.schema.js';
import type { AuthContext } from '../../common/interfaces/auth-context.interface.js';
import { assertMongoId, slugify } from '../../common/utils/mongo-id.util.js';
import { TicketPriority } from '../../common/enums/ticket.enums.js';
import type {
  CreateOrganizationDto,
  UpdateOrganizationDto,
  UpdateOrganizationStatusDto,
} from './dto/organization.dto.js';
import {
  toOrganizationRecord,
  withOrganizationRole,
  type OrganizationRecord,
  type OrganizationResponseDto,
} from './dto/organization-response.dto.js';

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly organizationsRepository: OrganizationsRepository,
    private readonly membershipsRepository: MembershipsRepository,
    private readonly sessionService: SessionService,
    private readonly cacheService: CacheService,
    private readonly auditService: AuditService,
  ) {}

  async create(
    auth: AuthContext,
    dto: CreateOrganizationDto,
  ): Promise<OrganizationResponseDto> {
    const baseSlug = slugify(dto.name);
    const settings = this.resolveSettings(
      DEFAULT_ORGANIZATION_SETTINGS,
      dto.settings,
    );

    let organization: OrganizationEntity | undefined;
    let lastError: unknown;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const slug =
        attempt === 0 ? baseSlug : `${baseSlug}-${randomBytes(3).toString('hex')}`;

      try {
        organization = await this.organizationsRepository.create({
          name: dto.name,
          slug,
          description: dto.description?.trim() ?? '',
          isActive: true,
          createdBy: auth.userId,
          settings,
        });
        break;
      } catch (error) {
        lastError = error;

        if (isDuplicateKeyError(error)) {
          continue;
        }

        throw error;
      }
    }

    if (!organization) {
      throw lastError instanceof Error
        ? lastError
        : new BadRequestException('Unable to create organization');
    }

    try {
      await this.membershipsRepository.create({
        organizationId: organization._id.toString(),
        userId: auth.userId,
        role: Role.OWNER,
      });
    } catch (error) {
      await this.organizationsRepository.deleteById(organization._id.toString());
      throw error;
    }

    await this.auditService.record({
      organizationId: organization._id.toString(),
      actorId: auth.userId,
      action: AuditAction.ORGANIZATION_CREATED,
      resourceType: 'organization',
      resourceId: organization._id.toString(),
      changes: { name: organization.name, slug: organization.slug },
    });

    const session = await this.sessionService.getSession(auth.sessionId);

    if (session) {
      await this.sessionService.setActiveOrganization(
        session,
        organization._id.toString(),
      );
    }

    return withOrganizationRole(
      toOrganizationRecord(organization),
      Role.OWNER,
    );
  }

  async listForUser(userId: string): Promise<OrganizationResponseDto[]> {
    const memberships =
      await this.membershipsRepository.findActiveByUser(userId);

    if (memberships.length === 0) {
      return [];
    }

    const organizations = await this.organizationsRepository.findByIds(
      memberships.map((membership) => membership.organizationId.toString()),
    );
    const organizationMap = new Map(
      organizations.map((organization) => [
        organization._id.toString(),
        organization,
      ]),
    );

    const result: OrganizationResponseDto[] = [];

    for (const membership of memberships) {
      const organization = organizationMap.get(
        membership.organizationId.toString(),
      );

      if (organization) {
        result.push(
          withOrganizationRole(
            toOrganizationRecord(organization),
            membership.role,
          ),
        );
      }
    }

    return result;
  }

  async getForUser(
    organizationId: string,
    auth: AuthContext,
  ): Promise<OrganizationResponseDto> {
    assertMongoId(organizationId, 'organization ID');

    const { membership } = await this.requireMembership(
      organizationId,
      auth.userId,
      [Role.OWNER, Role.ADMIN, Role.AGENT, Role.CUSTOMER],
      false,
    );

    const record = await this.getOrganizationRecord(organizationId);
    return withOrganizationRole(record, membership.role);
  }

  async update(
    organizationId: string,
    auth: AuthContext,
    dto: UpdateOrganizationDto,
  ): Promise<OrganizationResponseDto> {
    assertMongoId(organizationId, 'organization ID');

    const { organization, membership } = await this.requireMembership(
      organizationId,
      auth.userId,
      [Role.OWNER, Role.ADMIN],
      true,
    );

    const set: Record<string, unknown> = {};
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};

    if (dto.name !== undefined && dto.name !== organization.name) {
      set.name = dto.name;
      before.name = organization.name;
      after.name = dto.name;
    }

    if (dto.description !== undefined) {
      const description = dto.description.trim();

      if (description !== organization.description) {
        set.description = description;
        before.description = organization.description;
        after.description = description;
      }
    }

    if (dto.settings !== undefined) {
      const current = this.currentSettings(organization);
      const merged = this.resolveSettings(current, dto.settings);

      if (JSON.stringify(merged) !== JSON.stringify(current)) {
        set.settings = merged;
        before.settings = current;
        after.settings = merged;
      }
    }

    if (Object.keys(set).length === 0) {
      const record = await this.getOrganizationRecord(organizationId);
      return withOrganizationRole(record, membership.role);
    }

    const updated = await this.organizationsRepository.updateById(
      organizationId,
      { $set: set },
    );

    if (!updated) {
      throw new NotFoundException('Organization not found');
    }

    await this.invalidateOrganizationCache(organizationId);

    await this.auditService.record({
      organizationId,
      actorId: auth.userId,
      action: AuditAction.ORGANIZATION_UPDATED,
      resourceType: 'organization',
      resourceId: organizationId,
      changes: { before, after },
    });

    return withOrganizationRole(
      toOrganizationRecord(updated),
      membership.role,
    );
  }

  async updateStatus(
    organizationId: string,
    auth: AuthContext,
    dto: UpdateOrganizationStatusDto,
  ): Promise<OrganizationResponseDto> {
    assertMongoId(organizationId, 'organization ID');

    const { organization, membership } = await this.requireMembership(
      organizationId,
      auth.userId,
      [Role.OWNER],
      false,
    );

    if (organization.isActive === dto.isActive) {
      const record = await this.getOrganizationRecord(organizationId);
      return withOrganizationRole(record, membership.role);
    }

    const updated = await this.organizationsRepository.updateById(
      organizationId,
      { $set: { isActive: dto.isActive } },
    );

    if (!updated) {
      throw new NotFoundException('Organization not found');
    }

    await this.invalidateOrganizationCache(organizationId);

    await this.auditService.record({
      organizationId,
      actorId: auth.userId,
      action: AuditAction.ORGANIZATION_STATUS_CHANGED,
      resourceType: 'organization',
      resourceId: organizationId,
      changes: {
        before: { isActive: organization.isActive },
        after: { isActive: dto.isActive },
      },
    });

    return withOrganizationRole(
      toOrganizationRecord(updated),
      membership.role,
    );
  }

  async switchOrganization(
    organizationId: string,
    auth: AuthContext,
  ): Promise<{ activeOrganizationId: string; organization: OrganizationResponseDto }> {
    assertMongoId(organizationId, 'organization ID');

    const { organization, membership } = await this.requireMembership(
      organizationId,
      auth.userId,
      [Role.OWNER, Role.ADMIN, Role.AGENT, Role.CUSTOMER],
      true,
    );

    const session = await this.sessionService.getSession(auth.sessionId);

    if (!session) {
      throw new UnauthorizedException('Session expired or invalid');
    }

    await this.sessionService.setActiveOrganization(session, organizationId);
    const record = await this.getOrganizationRecord(organizationId);

    return {
      activeOrganizationId: organizationId,
      organization: withOrganizationRole(record, membership.role),
    };
  }

  async getOrganizationRecord(
    organizationId: string,
  ): Promise<OrganizationRecord> {
    const cached = await this.cacheService.get<OrganizationRecord>(
      organizationId,
      'org',
      organizationId,
    );

    if (cached) {
      return cached;
    }

    const organization =
      await this.organizationsRepository.findById(organizationId);

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    const record = toOrganizationRecord(organization);
    await this.cacheService.setWithTtl(
      organizationId,
      ['org', organizationId],
      record,
      120,
    );

    return record;
  }

  private async requireMembership(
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

  private async invalidateOrganizationCache(
    organizationId: string,
  ): Promise<void> {
    await this.cacheService.invalidateExact(organizationId, 'org', organizationId);
  }

  private currentSettings(organization: OrganizationEntity): OrganizationSettings {
    return {
      ...DEFAULT_ORGANIZATION_SETTINGS,
      ...(organization.settings ?? {}),
    };
  }

  private resolveSettings(
    base: OrganizationSettings,
    update?: Partial<OrganizationSettings>,
  ): OrganizationSettings {
    const resolved: OrganizationSettings = {
      timezone: update?.timezone ?? base.timezone,
      ticketNumberPrefix:
        update?.ticketNumberPrefix ?? base.ticketNumberPrefix,
      defaultPriority:
        update?.defaultPriority ?? base.defaultPriority,
    };

    try {
      new Intl.DateTimeFormat('en-US', {
        timeZone: resolved.timezone,
      }).format();
    } catch {
      throw new BadRequestException('Invalid timezone');
    }

    if (!Object.values(TicketPriority).includes(resolved.defaultPriority)) {
      throw new BadRequestException('Invalid default priority');
    }

    return resolved;
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: number }).code === 11000
  );
}
