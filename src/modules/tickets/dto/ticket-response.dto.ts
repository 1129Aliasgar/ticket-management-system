import { ApiProperty } from '@nestjs/swagger';
import type { Types } from 'mongoose';
import {
  TicketPriority,
  TicketStatus,
} from '../../../common/enums/ticket.enums.js';
import type { TicketEntity } from '../schemas/ticket.schema.js';

export class TicketResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  organizationId!: string;

  @ApiProperty({ example: 'TKT-000001' })
  ticketNumber!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  description!: string;

  @ApiProperty({ enum: TicketPriority })
  priority!: TicketPriority;

  @ApiProperty({ enum: TicketStatus })
  status!: TicketStatus;

  @ApiProperty()
  departmentId!: string;

  @ApiProperty()
  categoryId!: string;

  @ApiProperty()
  customerId!: string;

  @ApiProperty()
  createdBy!: string;

  @ApiProperty({ nullable: true, type: String })
  assignedAgentId!: string | null;

  @ApiProperty({ type: [String] })
  tags!: string[];

  @ApiProperty({ description: 'Optimistic concurrency version' })
  version!: number;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  resolvedAt!: Date | null;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  closedAt!: Date | null;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  reopenedAt!: Date | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  deletedAt!: Date | null;

  @ApiProperty({ nullable: true, type: String })
  deletedBy!: string | null;

  static from(ticket: TicketEntity): TicketResponseDto {
    return {
      id: ticket._id.toString(),
      organizationId: (ticket.organizationId as Types.ObjectId).toString(),
      ticketNumber: ticket.ticketNumber,
      title: ticket.title,
      description: ticket.description,
      priority: ticket.priority,
      status: ticket.status,
      departmentId: (ticket.departmentId as Types.ObjectId).toString(),
      categoryId: (ticket.categoryId as Types.ObjectId).toString(),
      customerId: (ticket.customerId as Types.ObjectId).toString(),
      createdBy: (ticket.createdBy as Types.ObjectId).toString(),
      assignedAgentId: ticket.assignedAgentId
        ? (ticket.assignedAgentId as Types.ObjectId).toString()
        : null,
      tags: ticket.tags ?? [],
      version: ticket.version ?? 0,
      resolvedAt: ticket.resolvedAt ?? null,
      closedAt: ticket.closedAt ?? null,
      reopenedAt: ticket.reopenedAt ?? null,
      createdAt: ticket.createdAt,
      updatedAt: ticket.updatedAt,
      deletedAt: ticket.deletedAt ?? null,
      deletedBy: ticket.deletedBy
        ? (ticket.deletedBy as Types.ObjectId).toString()
        : null,
    };
  }
}

export class TicketListResponseDto {
  @ApiProperty({ type: [TicketResponseDto] })
  items!: TicketResponseDto[];

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;

  @ApiProperty({ example: false })
  hasNextPage!: boolean;

  @ApiProperty({ example: false })
  hasPreviousPage!: boolean;
}

export class TicketDeletedResponseDto {
  @ApiProperty()
  message!: string;

  @ApiProperty()
  id!: string;
}

export class BulkAssignResponseDto {
  @ApiProperty()
  matched!: number;

  @ApiProperty()
  modified!: number;

  @ApiProperty({ nullable: true, type: String })
  assignedAgentId!: string | null;
}
