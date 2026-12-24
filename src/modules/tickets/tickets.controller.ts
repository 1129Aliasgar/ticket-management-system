import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import {
  CurrentActor,
  Permissions,
  RequireOrganization,
} from '../../common/decorators/auth.decorators.js';
import { Permission } from '../../common/authz/roles.js';
import type { ActorContext } from '../../common/interfaces/auth-context.interface.js';
import { TicketsService } from './tickets.service.js';
import {
  AssignTicketDto,
  BulkAssignTicketsDto,
  ChangeTicketStatusDto,
  CreateTicketDto,
  ListTicketsQueryDto,
  UpdateTicketDto,
} from './dto/ticket.dto.js';
import {
  BulkAssignResponseDto,
  TicketDeletedResponseDto,
  TicketListResponseDto,
  TicketResponseDto,
} from './dto/ticket-response.dto.js';

@ApiTags('Tickets')
@ApiCookieAuth('resolve_sid')
@Controller('tickets')
@RequireOrganization()
export class TicketsController {
  constructor(private readonly ticketsService: TicketsService) {}

  @Post()
  @Permissions(Permission.TICKET_CREATE)
  @ApiOperation({
    summary: 'Create a ticket',
    description:
      'Creates a ticket in the active organization. Tickets start in OPEN status. Customers may only create tickets for themselves and cannot assign agents.',
  })
  @ApiCreatedResponse({ type: TicketResponseDto })
  create(
    @CurrentActor() actor: ActorContext,
    @Body() dto: CreateTicketDto,
  ) {
    return this.ticketsService.create(actor, dto);
  }

  @Get()
  @Permissions(Permission.TICKET_READ)
  @ApiOperation({
    summary: 'List tickets with filtering, full-text search, sorting, and pagination',
    description:
      'Tenant-scoped to the active organization. CUSTOMER callers are always restricted to tickets where they are the customer. Response data shape: { items, page, limit, total, totalPages, hasNextPage, hasPreviousPage }.',
  })
  @ApiOkResponse({
    description: 'Paginated ticket list',
    type: TicketListResponseDto,
  })
  list(
    @CurrentActor() actor: ActorContext,
    @Query() query: ListTicketsQueryDto,
  ) {
    return this.ticketsService.list(actor, query);
  }

  @Patch('bulk/assign')
  @Permissions(Permission.TICKET_ASSIGN)
  @ApiOperation({
    summary: 'Bulk assign or unassign up to 100 tickets',
    description:
      'Validates all tickets and the target agent before applying a single updateMany. Does not use per-ticket version checks; each updated ticket still increments its version.',
  })
  @ApiOkResponse({ type: BulkAssignResponseDto })
  bulkAssign(
    @CurrentActor() actor: ActorContext,
    @Body() dto: BulkAssignTicketsDto,
  ) {
    return this.ticketsService.bulkAssign(actor, dto);
  }

  @Get(':id')
  @Permissions(Permission.TICKET_READ)
  @ApiOperation({
    summary: 'Get ticket details',
    description:
      'Customers receive 404 for tickets they do not own. Soft-deleted tickets are hidden.',
  })
  @ApiOkResponse({ type: TicketResponseDto })
  get(@CurrentActor() actor: ActorContext, @Param('id') id: string) {
    return this.ticketsService.get(actor, id);
  }

  @Patch(':id')
  @Permissions(Permission.TICKET_UPDATE)
  @ApiOperation({
    summary: 'Update ticket fields (title, description, priority, department, category, tags)',
    description:
      'Requires the current version for optimistic concurrency. A stale version returns 409. Status and assignment have dedicated endpoints.',
  })
  @ApiOkResponse({ type: TicketResponseDto })
  update(
    @CurrentActor() actor: ActorContext,
    @Param('id') id: string,
    @Body() dto: UpdateTicketDto,
  ) {
    return this.ticketsService.update(actor, id, dto);
  }

  @Patch(':id/assign')
  @Permissions(Permission.TICKET_ASSIGN)
  @ApiOperation({
    summary: 'Assign or unassign a ticket',
    description:
      'Agent must be an active OWNER/ADMIN/AGENT member assigned to the ticket department. Requires the current version.',
  })
  @ApiOkResponse({ type: TicketResponseDto })
  assign(
    @CurrentActor() actor: ActorContext,
    @Param('id') id: string,
    @Body() dto: AssignTicketDto,
  ) {
    return this.ticketsService.assign(actor, id, dto);
  }

  @Patch(':id/status')
  @Permissions(Permission.TICKET_UPDATE)
  @ApiOperation({
    summary: 'Change ticket status with lifecycle transition validation',
    description:
      'Allowed transitions: OPEN -> IN_PROGRESS|RESOLVED|CLOSED; IN_PROGRESS -> OPEN|RESOLVED|CLOSED; RESOLVED -> CLOSED|REOPENED; CLOSED -> REOPENED; REOPENED -> OPEN|IN_PROGRESS|RESOLVED|CLOSED. Requires the current version.',
  })
  @ApiOkResponse({ type: TicketResponseDto })
  changeStatus(
    @CurrentActor() actor: ActorContext,
    @Param('id') id: string,
    @Body() dto: ChangeTicketStatusDto,
  ) {
    return this.ticketsService.changeStatus(actor, id, dto);
  }

  @Delete(':id')
  @Permissions(Permission.TICKET_DELETE)
  @ApiOperation({
    summary: 'Soft delete a ticket (OWNER/ADMIN)',
    description:
      'Sets deletedAt/deletedBy and increments version. Audit history is preserved.',
  })
  @ApiOkResponse({ type: TicketDeletedResponseDto })
  remove(@CurrentActor() actor: ActorContext, @Param('id') id: string) {
    return this.ticketsService.remove(actor, id);
  }

  @Patch(':id/restore')
  @Permissions(Permission.TICKET_RESTORE)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Restore a soft-deleted ticket (OWNER/ADMIN)',
  })
  @ApiOkResponse({ type: TicketResponseDto })
  restore(@CurrentActor() actor: ActorContext, @Param('id') id: string) {
    return this.ticketsService.restore(actor, id);
  }
}
