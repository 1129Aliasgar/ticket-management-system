import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { QueryFilter } from 'mongoose';

import { AGENT_ROLES, Role } from '../../common/authz/roles.js';
import {
  TICKET_STATUS_TRANSITIONS,
  TicketPriority,
  TicketStatus,
} from '../../common/enums/ticket.enums.js';
import type {
  ActorContext,
  PaginatedResult,
} from '../../common/interfaces/auth-context.interface.js';
import { assertMongoId } from '../../common/utils/mongo-id.util.js';
import { buildPaginatedResult } from '../../common/utils/pagination.util.js';
import { CacheService } from '../../core/cache/cache.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AuditAction } from '../audit/schemas/audit-log.schema.js';
import { CategoriesRepository } from '../categories/repositories/categories.repository.js';
import { DepartmentsRepository } from '../departments/repositories/departments.repository.js';
import { MembershipsRepository } from '../organizations/repositories/memberships.repository.js';
import { OrganizationsRepository } from '../organizations/repositories/organizations.repository.js';
import { TicketCounterRepository } from './repositories/ticket-counter.repository.js';
import { TicketsRepository } from './repositories/tickets.repository.js';
import type { Ticket, TicketEntity } from './schemas/ticket.schema.js';
import type {
  AssignTicketDto,
  BulkAssignTicketsDto,
  ChangeTicketStatusDto,
  CreateTicketDto,
  ListTicketsQueryDto,
  UpdateTicketDto,
} from './dto/ticket.dto.js';
import {
  TicketResponseDto,
  type BulkAssignResponseDto,
} from './dto/ticket-response.dto.js';

@Injectable()
export class TicketsService {
  constructor(
    private readonly ticketsRepository: TicketsRepository,
    private readonly ticketCounterRepository: TicketCounterRepository,
    private readonly organizationsRepository: OrganizationsRepository,
    private readonly departmentsRepository: DepartmentsRepository,
    private readonly categoriesRepository: CategoriesRepository,
    private readonly membershipsRepository: MembershipsRepository,
    private readonly auditService: AuditService,
    private readonly cacheService: CacheService,
  ) {}

  async create(
    actor: ActorContext,
    dto: CreateTicketDto,
  ): Promise<TicketResponseDto> {
    let customerId = actor.userId;
    let assignedAgentId: string | null = dto.assignedAgentId ?? null;

    if (actor.role === Role.CUSTOMER) {
      if (dto.customerId && dto.customerId !== actor.userId) {
        throw new ForbiddenException(
          'Customers can only create tickets for themselves',
        );
      }

      if (dto.assignedAgentId) {
        throw new ForbiddenException('Customers cannot assign tickets');
      }
    } else if (dto.customerId) {
      customerId = dto.customerId;
    }

    await this.requireActiveDepartment(actor.organizationId, dto.departmentId);
    await this.requireActiveCategory(actor.organizationId, dto.categoryId);
    await this.requireActiveMember(actor.organizationId, customerId, 'Customer');

    if (assignedAgentId) {
      await this.validateAssignableAgent(
        actor.organizationId,
        dto.departmentId,
        assignedAgentId,
      );
    }

    const organization = await this.organizationsRepository.findById(
      actor.organizationId,
    );

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    const prefix = organization.settings?.ticketNumberPrefix ?? 'TKT';
    const priority =
      dto.priority ??
      organization.settings?.defaultPriority ??
      TicketPriority.MEDIUM;
    const tags = dto.tags ? [...new Set(dto.tags)] : [];

    let ticket: TicketEntity | undefined;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const sequence = await this.ticketCounterRepository.nextTicketSequence(
        actor.organizationId,
      );
      const ticketNumber = `${prefix}-${String(sequence).padStart(6, '0')}`;

      try {
        ticket = await this.ticketsRepository.create({
          organizationId: actor.organizationId,
          ticketNumber,
          title: dto.title,
          description: dto.description,
          priority,
          status: TicketStatus.OPEN,
          departmentId: dto.departmentId,
          categoryId: dto.categoryId,
          customerId,
          createdBy: actor.userId,
          assignedAgentId,
          tags,
          version: 0,
          resolvedAt: null,
          closedAt: null,
          reopenedAt: null,
          deletedAt: null,
          deletedBy: null,
        });
        break;
      } catch (error) {
        if (isDuplicateKeyError(error)) {
          continue;
        }

        throw error;
      }
    }

    if (!ticket) {
      throw new ConflictException('Unable to allocate a unique ticket number');
    }

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.TICKET_CREATED,
      resourceType: 'ticket',
      resourceId: ticket._id.toString(),
      changes: {
        ticketNumber: ticket.ticketNumber,
        status: ticket.status,
        priority: ticket.priority,
        departmentId: dto.departmentId,
        categoryId: dto.categoryId,
        customerId,
        assignedAgentId,
      },
    });

    await this.invalidateAnalytics(actor.organizationId);

    return TicketResponseDto.from(ticket);
  }

  async list(
    actor: ActorContext,
    query: ListTicketsQueryDto,
  ): Promise<PaginatedResult<TicketResponseDto>> {
    const includeDeleted = query.includeDeleted === true;

    if (includeDeleted && actor.role !== Role.OWNER && actor.role !== Role.ADMIN) {
      throw new ForbiddenException('Insufficient permissions');
    }

    if (
      actor.role === Role.CUSTOMER &&
      query.customerId &&
      query.customerId !== actor.userId
    ) {
      throw new ForbiddenException('Customers can only view their own tickets');
    }

    const filter: QueryFilter<Ticket> = {
      organizationId: actor.organizationId,
    };

    if (!includeDeleted) {
      filter.deletedAt = null;
    }

    if (query.status) filter.status = query.status;
    if (query.priority) filter.priority = query.priority;
    if (query.departmentId) filter.departmentId = query.departmentId;
    if (query.categoryId) filter.categoryId = query.categoryId;
    if (query.assignedAgentId) filter.assignedAgentId = query.assignedAgentId;
    if (query.ticketNumber) filter.ticketNumber = query.ticketNumber;
    if (query.tag) filter.tags = query.tag;

    if (actor.role === Role.CUSTOMER) {
      filter.customerId = actor.userId;
    } else if (query.customerId) {
      filter.customerId = query.customerId;
    }

    if (query.search) {
      filter.$text = { $search: query.search };
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const sortBy = query.sortBy ?? 'createdAt';
    const direction = query.sortOrder === 'asc' ? 1 : -1;
    const sort: Record<string, 1 | -1> = {
      [sortBy]: direction,
      _id: direction,
    };

    const [total, tickets] = await Promise.all([
      this.ticketsRepository.count(filter),
      this.ticketsRepository.findMany(
        filter,
        sort,
        (page - 1) * limit,
        limit,
      ),
    ]);

    return buildPaginatedResult(
      tickets.map((ticket) => TicketResponseDto.from(ticket)),
      page,
      limit,
      total,
    );
  }

  async get(actor: ActorContext, id: string): Promise<TicketResponseDto> {
    const ticket = await this.getAccessibleTicket(actor, id);
    return TicketResponseDto.from(ticket);
  }

  async update(
    actor: ActorContext,
    id: string,
    dto: UpdateTicketDto,
  ): Promise<TicketResponseDto> {
    const ticket = await this.getAccessibleTicket(actor, id);
    const set: Record<string, unknown> = {};
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};

    if (dto.title !== undefined && dto.title !== ticket.title) {
      set.title = dto.title;
      before.title = ticket.title;
      after.title = dto.title;
    }

    if (dto.description !== undefined && dto.description !== ticket.description) {
      set.description = dto.description;
      before.description = ticket.description;
      after.description = dto.description;
    }

    if (dto.priority !== undefined && dto.priority !== ticket.priority) {
      set.priority = dto.priority;
      before.priority = ticket.priority;
      after.priority = dto.priority;
    }

    if (dto.departmentId !== undefined) {
      const currentDepartmentId = ticket.departmentId.toString();

      if (dto.departmentId !== currentDepartmentId) {
        await this.requireActiveDepartment(
          actor.organizationId,
          dto.departmentId,
        );

        if (ticket.assignedAgentId) {
          await this.validateAssignableAgent(
            actor.organizationId,
            dto.departmentId,
            ticket.assignedAgentId.toString(),
          );
        }

        set.departmentId = dto.departmentId;
        before.departmentId = currentDepartmentId;
        after.departmentId = dto.departmentId;
      }
    }

    if (dto.categoryId !== undefined) {
      const currentCategoryId = ticket.categoryId.toString();

      if (dto.categoryId !== currentCategoryId) {
        await this.requireActiveCategory(
          actor.organizationId,
          dto.categoryId,
        );
        set.categoryId = dto.categoryId;
        before.categoryId = currentCategoryId;
        after.categoryId = dto.categoryId;
      }
    }

    if (dto.tags !== undefined) {
      const tags = [...new Set(dto.tags)];
      const currentTags = ticket.tags ?? [];

      if (JSON.stringify(tags) !== JSON.stringify(currentTags)) {
        set.tags = tags;
        before.tags = currentTags;
        after.tags = tags;
      }
    }

    if (Object.keys(set).length === 0) {
      return TicketResponseDto.from(ticket);
    }

    const updated = await this.ticketsRepository.updateOneAtomic(
      {
        _id: id,
        organizationId: actor.organizationId,
        deletedAt: null,
        version: dto.version,
      },
      {
        $set: set,
        $inc: { version: 1 },
      },
    );

    if (!updated) {
      await this.throwVersionConflict(actor.organizationId, id);
    }

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.TICKET_UPDATED,
      resourceType: 'ticket',
      resourceId: id,
      changes: { before, after },
    });

    await this.invalidateAnalytics(actor.organizationId);

    return TicketResponseDto.from(updated!);
  }

  async assign(
    actor: ActorContext,
    id: string,
    dto: AssignTicketDto,
  ): Promise<TicketResponseDto> {
    if (dto.assignedAgentId === undefined) {
      throw new BadRequestException(
        'assignedAgentId is required (use null to unassign)',
      );
    }

    const ticket = await this.getAccessibleTicket(actor, id);
    const currentAssignee = ticket.assignedAgentId?.toString() ?? null;
    const newAssignee = dto.assignedAgentId;

    if (currentAssignee === newAssignee) {
      return TicketResponseDto.from(ticket);
    }

    if (newAssignee !== null) {
      const department = await this.departmentsRepository.findByIdInOrganization(
        ticket.departmentId.toString(),
        actor.organizationId,
      );

      if (!department || !department.isActive) {
        throw new BadRequestException(
          'Ticket department is inactive; move the ticket to an active department before assigning',
        );
      }

      await this.validateAssignableAgent(
        actor.organizationId,
        ticket.departmentId.toString(),
        newAssignee,
      );
    }

    const updated = await this.ticketsRepository.updateOneAtomic(
      {
        _id: id,
        organizationId: actor.organizationId,
        deletedAt: null,
        version: dto.version,
      },
      {
        $set: { assignedAgentId: newAssignee },
        $inc: { version: 1 },
      },
    );

    if (!updated) {
      await this.throwVersionConflict(actor.organizationId, id);
    }

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.TICKET_ASSIGNED,
      resourceType: 'ticket',
      resourceId: id,
      changes: {
        before: { assignedAgentId: currentAssignee },
        after: { assignedAgentId: newAssignee },
      },
    });

    await this.invalidateAnalytics(actor.organizationId);

    return TicketResponseDto.from(updated!);
  }

  async changeStatus(
    actor: ActorContext,
    id: string,
    dto: ChangeTicketStatusDto,
  ): Promise<TicketResponseDto> {
    const ticket = await this.getAccessibleTicket(actor, id);
    const currentStatus = ticket.status;

    if (currentStatus === dto.status) {
      throw new BadRequestException(`Ticket is already in status ${dto.status}`);
    }

    const allowed = TICKET_STATUS_TRANSITIONS[currentStatus] ?? [];

    if (!allowed.includes(dto.status)) {
      throw new BadRequestException(
        `Invalid status transition from ${currentStatus} to ${dto.status}`,
      );
    }

    const now = new Date();
    const set: Record<string, unknown> = { status: dto.status };

    switch (dto.status) {
      case TicketStatus.RESOLVED:
        set.resolvedAt = now;
        break;
      case TicketStatus.CLOSED:
        set.closedAt = now;
        set.resolvedAt = ticket.resolvedAt ?? now;
        break;
      case TicketStatus.REOPENED:
        set.reopenedAt = now;
        set.resolvedAt = null;
        set.closedAt = null;
        break;
      default:
        break;
    }

    const updated = await this.ticketsRepository.updateOneAtomic(
      {
        _id: id,
        organizationId: actor.organizationId,
        deletedAt: null,
        version: dto.version,
      },
      {
        $set: set,
        $inc: { version: 1 },
      },
    );

    if (!updated) {
      await this.throwVersionConflict(actor.organizationId, id);
    }

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.TICKET_STATUS_CHANGED,
      resourceType: 'ticket',
      resourceId: id,
      changes: {
        before: { status: currentStatus },
        after: { status: dto.status },
      },
    });

    await this.invalidateAnalytics(actor.organizationId);

    return TicketResponseDto.from(updated!);
  }

  async remove(
    actor: ActorContext,
    id: string,
  ): Promise<{ message: string; id: string }> {
    const ticket = await this.getAccessibleTicket(actor, id);

    const updated = await this.ticketsRepository.updateOneAtomic(
      {
        _id: id,
        organizationId: actor.organizationId,
        deletedAt: null,
      },
      {
        $set: { deletedAt: new Date(), deletedBy: actor.userId },
        $inc: { version: 1 },
      },
    );

    if (!updated) {
      throw new NotFoundException('Ticket not found');
    }

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.TICKET_DELETED,
      resourceType: 'ticket',
      resourceId: id,
      changes: {
        ticketNumber: ticket.ticketNumber,
        title: ticket.title,
      },
    });

    await this.invalidateAnalytics(actor.organizationId);

    return { message: 'Ticket deleted successfully', id };
  }

  async restore(
    actor: ActorContext,
    id: string,
  ): Promise<TicketResponseDto> {
    assertMongoId(id, 'ticket ID');

    const existing = await this.ticketsRepository.findByIdInOrganization(
      id,
      actor.organizationId,
      true,
    );

    if (!existing) {
      throw new NotFoundException('Ticket not found');
    }

    if (!existing.deletedAt) {
      throw new BadRequestException('Ticket is not deleted');
    }

    const restored = await this.ticketsRepository.updateOneAtomic(
      {
        _id: id,
        organizationId: actor.organizationId,
        deletedAt: { $ne: null },
      },
      {
        $set: { deletedAt: null, deletedBy: null },
        $inc: { version: 1 },
      },
    );

    if (!restored) {
      await this.throwVersionConflict(actor.organizationId, id);
    }

    await this.auditService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.TICKET_RESTORED,
      resourceType: 'ticket',
      resourceId: id,
      changes: {
        ticketNumber: existing.ticketNumber,
        title: existing.title,
      },
    });

    await this.invalidateAnalytics(actor.organizationId);

    return TicketResponseDto.from(restored!);
  }

  async bulkAssign(
    actor: ActorContext,
    dto: BulkAssignTicketsDto,
  ): Promise<BulkAssignResponseDto> {
    if (dto.assignedAgentId === undefined) {
      throw new BadRequestException(
        'assignedAgentId is required (use null to unassign)',
      );
    }

    const ticketIds = [...new Set(dto.ticketIds)];
    const tickets = await this.ticketsRepository.findByIdsInOrganization(
      ticketIds,
      actor.organizationId,
    );

    if (tickets.length !== ticketIds.length) {
      throw new NotFoundException('One or more tickets were not found');
    }

    const assignee = dto.assignedAgentId;

    if (assignee !== null) {
      const departmentIds = [
        ...new Set(tickets.map((ticket) => ticket.departmentId.toString())),
      ];

      for (const departmentId of departmentIds) {
        const department =
          await this.departmentsRepository.findByIdInOrganization(
            departmentId,
            actor.organizationId,
          );

        if (!department || !department.isActive) {
          throw new BadRequestException(
            'One or more ticket departments are inactive; move the tickets before assigning',
          );
        }

        await this.validateAssignableAgent(
          actor.organizationId,
          departmentId,
          assignee,
        );
      }
    }

    const result = await this.ticketsRepository.updateManyAtomic(
      {
        _id: { $in: ticketIds },
        organizationId: actor.organizationId,
        deletedAt: null,
      },
      {
        $set: { assignedAgentId: assignee },
        $inc: { version: 1 },
      },
    );

    const auditEntries = tickets
      .filter(
        (ticket) => (ticket.assignedAgentId?.toString() ?? null) !== assignee,
      )
      .map((ticket) => ({
        organizationId: actor.organizationId,
        actorId: actor.userId,
        action: AuditAction.TICKET_ASSIGNED,
        resourceType: 'ticket',
        resourceId: ticket._id.toString(),
        changes: {
          before: {
            assignedAgentId: ticket.assignedAgentId?.toString() ?? null,
          },
          after: { assignedAgentId: assignee },
        },
      }));

    if (auditEntries.length > 0) {
      await this.auditService.recordMany(auditEntries);
    }

    await this.invalidateAnalytics(actor.organizationId);

    return {
      matched: result.matchedCount,
      modified: result.modifiedCount,
      assignedAgentId: assignee,
    };
  }

  private async getAccessibleTicket(
    actor: ActorContext,
    id: string,
    includeDeleted = false,
  ): Promise<TicketEntity> {
    assertMongoId(id, 'ticket ID');

    const ticket = await this.ticketsRepository.findByIdInOrganization(
      id,
      actor.organizationId,
      includeDeleted,
    );

    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }

    if (
      actor.role === Role.CUSTOMER &&
      ticket.customerId.toString() !== actor.userId
    ) {
      throw new NotFoundException('Ticket not found');
    }

    return ticket;
  }

  private async requireActiveDepartment(
    organizationId: string,
    departmentId: string,
  ): Promise<void> {
    const department = await this.departmentsRepository.findByIdInOrganization(
      departmentId,
      organizationId,
    );

    if (!department || !department.isActive) {
      throw new BadRequestException('Department not found or inactive');
    }
  }

  private async requireActiveCategory(
    organizationId: string,
    categoryId: string,
  ): Promise<void> {
    const category = await this.categoriesRepository.findByIdInOrganization(
      categoryId,
      organizationId,
    );

    if (!category || !category.isActive) {
      throw new BadRequestException('Category not found or inactive');
    }
  }

  private async requireActiveMember(
    organizationId: string,
    userId: string,
    label: string,
  ): Promise<void> {
    const membership =
      await this.membershipsRepository.findActiveByOrganizationAndUser(
        organizationId,
        userId,
      );

    if (!membership) {
      throw new BadRequestException(
        `${label} must be an active member of the organization`,
      );
    }
  }

  private async validateAssignableAgent(
    organizationId: string,
    departmentId: string,
    agentId: string,
  ): Promise<void> {
    const membership =
      await this.membershipsRepository.findActiveByOrganizationAndUser(
        organizationId,
        agentId,
      );

    if (!membership || !AGENT_ROLES.includes(membership.role)) {
      throw new BadRequestException(
        'Assigned agent must be an active organization member with an AGENT, ADMIN, or OWNER role',
      );
    }

    const belongsToDepartment = (membership.departmentIds ?? []).some(
      (id) => id.toString() === departmentId,
    );

    if (!belongsToDepartment) {
      throw new BadRequestException(
        'Assigned agent does not belong to the ticket department',
      );
    }
  }

  private async throwVersionConflict(
    organizationId: string,
    ticketId: string,
  ): Promise<never> {
    const current = await this.ticketsRepository.findByIdInOrganization(
      ticketId,
      organizationId,
      true,
    );

    if (!current || current.deletedAt) {
      throw new NotFoundException('Ticket not found');
    }

    throw new ConflictException(
      'Ticket was modified by another request. Reload the ticket and retry.',
    );
  }

  private async invalidateAnalytics(organizationId: string): Promise<void> {
    await this.cacheService.invalidatePrefix(organizationId, 'analytics:');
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
