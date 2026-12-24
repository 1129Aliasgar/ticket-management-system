import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { AGENT_ROLES, Role } from '../../common/authz/roles.js';
import type { ActorContext } from '../../common/interfaces/auth-context.interface.js';
import { assertMongoId } from '../../common/utils/mongo-id.util.js';
import { CacheService } from '../../core/cache/cache.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AuditAction } from '../audit/schemas/audit-log.schema.js';
import { MembershipsRepository } from '../organizations/repositories/memberships.repository.js';
import { DepartmentsRepository } from './repositories/departments.repository.js';
import type {
  CreateDepartmentDto,
  UpdateDepartmentDto,
  UpdateDepartmentStatusDto,
  AssignDepartmentAgentsDto,
} from './dto/department.dto.js';
import { DepartmentResponseDto } from './dto/department-response.dto.js';
import type { DepartmentEntity } from './schemas/department.schema.js';

@Injectable()
export class DepartmentsService {
  constructor(
    private readonly departmentsRepository: DepartmentsRepository,
    private readonly membershipsRepository: MembershipsRepository,
    private readonly cacheService: CacheService,
    private readonly auditService: AuditService,
  ) {}

  async list(
    actor: ActorContext,
    includeInactive: boolean,
  ): Promise<DepartmentResponseDto[]> {
    if (includeInactive && actor.role === Role.CUSTOMER) {
      throw new ForbiddenException('Insufficient permissions');
    }

    return this.cacheService.getOrSet(
      actor.organizationId,
      ['departments', 'list', includeInactive ? 'all' : 'active'],
      async () => {
        const departments = await this.departmentsRepository.findByOrganization(
          actor.organizationId,
          includeInactive,
        );
        const agentMap = await this.loadAgentMap(actor.organizationId);

        return departments.map((department) =>
          DepartmentResponseDto.from(
            department,
            agentMap.get(department._id.toString()) ?? [],
          ),
        );
      },
    );
  }

  async get(
    actor: ActorContext,
    id: string,
  ): Promise<DepartmentResponseDto> {
    assertMongoId(id, 'department ID');

    const cached = await this.cacheService.get<DepartmentResponseDto>(
      actor.organizationId,
      'departments',
      'item',
      id,
    );

    if (cached) {
      if (!cached.isActive && actor.role === Role.CUSTOMER) {
        throw new NotFoundException('Department not found');
      }

      return cached;
    }

    const department = await this.departmentsRepository.findByIdInOrganization(
      id,
      actor.organizationId,
    );

    if (!department) {
      throw new NotFoundException('Department not found');
    }

    if (!department.isActive && actor.role === Role.CUSTOMER) {
      throw new NotFoundException('Department not found');
    }

    const dto = await this.toResponseDto(department);
    await this.cacheService.setWithTtl(
      actor.organizationId,
      ['departments', 'item', id],
      dto,
      120,
    );

    return dto;
  }

  async create(
    actor: ActorContext,
    dto: CreateDepartmentDto,
  ): Promise<DepartmentResponseDto> {
    try {
      const department = await this.departmentsRepository.create({
        organizationId: actor.organizationId,
        name: dto.name,
        description: dto.description?.trim() ?? '',
        createdBy: actor.userId,
      });

      await this.invalidate(actor.organizationId);

      await this.auditService.record({
        organizationId: actor.organizationId,
        actorId: actor.userId,
        action: AuditAction.DEPARTMENT_CREATED,
        resourceType: 'department',
        resourceId: department._id.toString(),
        changes: {
          name: department.name,
          description: department.description,
        },
      });

      return DepartmentResponseDto.from(department, []);
    } catch (error) {
      if (isDuplicateKey(error)) {
        throw new ConflictException(
          'A department with this name already exists in the organization',
        );
      }

      throw error;
    }
  }

  async update(
    actor: ActorContext,
    id: string,
    dto: UpdateDepartmentDto,
  ): Promise<DepartmentResponseDto> {
    assertMongoId(id, 'department ID');

    const department = await this.departmentsRepository.findByIdInOrganization(
      id,
      actor.organizationId,
    );

    if (!department) {
      throw new NotFoundException('Department not found');
    }

    const set: Record<string, unknown> = {};
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};

    if (dto.name !== undefined && dto.name !== department.name) {
      set.name = dto.name;
      before.name = department.name;
      after.name = dto.name;
    }

    if (dto.description !== undefined) {
      const description = dto.description.trim();

      if (description !== department.description) {
        set.description = description;
        before.description = department.description;
        after.description = description;
      }
    }

    if (Object.keys(set).length === 0) {
      return this.toResponseDto(department);
    }

    let updated: DepartmentEntity | null;

    try {
      updated = await this.departmentsRepository.updateByIdInOrganization(
        id,
        actor.organizationId,
        { $set: set },
      );
    } catch (error) {
      if (isDuplicateKey(error)) {
        throw new ConflictException(
          'A department with this name already exists in the organization',
        );
      }

      throw error;
    }

    if (!updated) {
      throw new NotFoundException('Department not found');
    }

    await this.invalidate(actor.organizationId);

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.DEPARTMENT_UPDATED,
      resourceType: 'department',
      resourceId: id,
      changes: { before, after },
    });

    return this.toResponseDto(updated);
  }

  async updateStatus(
    actor: ActorContext,
    id: string,
    dto: UpdateDepartmentStatusDto,
  ): Promise<DepartmentResponseDto> {
    assertMongoId(id, 'department ID');

    const department = await this.departmentsRepository.findByIdInOrganization(
      id,
      actor.organizationId,
    );

    if (!department) {
      throw new NotFoundException('Department not found');
    }

    if (department.isActive === dto.isActive) {
      return this.toResponseDto(department);
    }

    const updated = await this.departmentsRepository.updateByIdInOrganization(
      id,
      actor.organizationId,
      { $set: { isActive: dto.isActive } },
    );

    if (!updated) {
      throw new NotFoundException('Department not found');
    }

    await this.invalidate(actor.organizationId);

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.DEPARTMENT_STATUS_CHANGED,
      resourceType: 'department',
      resourceId: id,
      changes: {
        before: { isActive: department.isActive },
        after: { isActive: dto.isActive },
      },
    });

    return this.toResponseDto(updated);
  }

  async assignAgents(
    actor: ActorContext,
    id: string,
    dto: AssignDepartmentAgentsDto,
  ): Promise<DepartmentResponseDto> {
    assertMongoId(id, 'department ID');

    const department = await this.departmentsRepository.findByIdInOrganization(
      id,
      actor.organizationId,
    );

    if (!department) {
      throw new NotFoundException('Department not found');
    }

    if (!department.isActive) {
      throw new BadRequestException('Department is inactive');
    }

    const agentIds = [...dto.agentIds];

    if (agentIds.length > 0) {
      const memberships = await this.membershipsRepository.findActiveByUsers(
        actor.organizationId,
        agentIds,
      );
      const validIds = new Set(
        memberships
          .filter((membership) => AGENT_ROLES.includes(membership.role))
          .map((membership) => membership.userId.toString()),
      );

      if (agentIds.some((agentId) => !validIds.has(agentId))) {
        throw new BadRequestException(
          'All assigned agents must be active organization members with an AGENT, ADMIN, or OWNER role',
        );
      }
    }

    const currentAgents =
      await this.membershipsRepository.findActiveByDepartment(
        actor.organizationId,
        id,
      );
    const before = currentAgents
      .map((membership) => membership.userId.toString())
      .sort();

    await this.membershipsRepository.addDepartmentToUsers(
      actor.organizationId,
      agentIds,
      id,
    );
    await this.membershipsRepository.removeDepartmentFromUsers(
      actor.organizationId,
      id,
      agentIds,
    );

    await this.invalidate(actor.organizationId);

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.DEPARTMENT_AGENTS_UPDATED,
      resourceType: 'department',
      resourceId: id,
      changes: {
        before: { agentIds: before },
        after: { agentIds: [...agentIds].sort() },
      },
    });

    return this.get(actor, id);
  }

  private async toResponseDto(
    department: DepartmentEntity,
  ): Promise<DepartmentResponseDto> {
    const agents = await this.membershipsRepository.findActiveByDepartment(
      department.organizationId.toString(),
      department._id.toString(),
    );

    return DepartmentResponseDto.from(
      department,
      agents.map((membership) => membership.userId.toString()).sort(),
    );
  }

  private async loadAgentMap(
    organizationId: string,
  ): Promise<Map<string, string[]>> {
    const memberships =
      await this.membershipsRepository.findActiveAgentsWithDepartments(
        organizationId,
      );
    const map = new Map<string, Set<string>>();

    for (const membership of memberships) {
      for (const departmentId of membership.departmentIds ?? []) {
        const key = departmentId.toString();
        const set = map.get(key) ?? new Set<string>();
        set.add(membership.userId.toString());
        map.set(key, set);
      }
    }

    return new Map(
      [...map.entries()].map(([key, set]) => [key, [...set].sort()]),
    );
  }

  private async invalidate(organizationId: string): Promise<void> {
    await this.cacheService.invalidatePrefix(organizationId, 'departments:');
    await this.cacheService.invalidatePrefix(organizationId, 'analytics:');
  }
}

function isDuplicateKey(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: number }).code === 11000
  );
}
