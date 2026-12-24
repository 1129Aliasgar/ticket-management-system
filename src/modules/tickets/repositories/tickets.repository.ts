import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { QueryFilter, Model, UpdateQuery } from 'mongoose';

import { Ticket, type TicketEntity } from '../schemas/ticket.schema.js';

export interface TicketCreateData {
  organizationId: string;
  ticketNumber: string;
  title: string;
  description: string;
  priority: Ticket['priority'];
  status: Ticket['status'];
  departmentId: string;
  categoryId: string;
  customerId: string;
  createdBy: string;
  assignedAgentId: string | null;
  tags: string[];
  version: number;
  resolvedAt: Date | null;
  closedAt: Date | null;
  reopenedAt: Date | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

@Injectable()
export class TicketsRepository {
  constructor(
    @InjectModel(Ticket.name)
    private readonly ticketModel: Model<Ticket>,
  ) {}

  async create(data: TicketCreateData): Promise<TicketEntity> {
    const ticket = await this.ticketModel.create(data);
    return ticket.toObject() as TicketEntity;
  }

  async findByIdInOrganization(
    id: string,
    organizationId: string,
    includeDeleted = false,
  ): Promise<TicketEntity | null> {
    return this.ticketModel
      .findOne({
        _id: id,
        organizationId,
        ...(includeDeleted ? {} : { deletedAt: null }),
      })
      .lean<TicketEntity>()
      .exec();
  }

  async findByIdsInOrganization(
    ids: string[],
    organizationId: string,
  ): Promise<TicketEntity[]> {
    return this.ticketModel
      .find({
        _id: { $in: ids },
        organizationId,
        deletedAt: null,
      })
      .lean<TicketEntity[]>()
      .exec();
  }

  async count(filter: QueryFilter<Ticket>): Promise<number> {
    return this.ticketModel.countDocuments(filter).exec();
  }

  async findMany(
    filter: QueryFilter<Ticket>,
    sort: Record<string, 1 | -1>,
    skip: number,
    limit: number,
  ): Promise<TicketEntity[]> {
    return this.ticketModel
      .find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean<TicketEntity[]>()
      .exec();
  }

  async updateOneAtomic(
    filter: QueryFilter<Ticket>,
    update: UpdateQuery<Ticket>,
  ): Promise<TicketEntity | null> {
    return this.ticketModel
      .findOneAndUpdate(filter, update, { returnDocument: 'after' })
      .lean<TicketEntity>()
      .exec();
  }

  async updateManyAtomic(
    filter: QueryFilter<Ticket>,
    update: UpdateQuery<Ticket>,
  ): Promise<{ matchedCount: number; modifiedCount: number }> {
    const result = await this.ticketModel.updateMany(filter, update).exec();
    return {
      matchedCount: result.matchedCount,
      modifiedCount: result.modifiedCount,
    };
  }
}
