import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { QueryFilter, Model } from 'mongoose';

import {
  buildPaginatedResult,
} from '../../common/utils/pagination.util.js';
import {
  AuditLog,
  type AuditLogEntity,
} from './schemas/audit-log.schema.js';
import type { AuditLogQueryDto } from './dto/audit-log.dto.js';
import type { PaginatedResult } from '../../common/interfaces/auth-context.interface.js';

export interface AuditEntryInput {
  organizationId: string;
  actorId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  changes?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  constructor(
    @InjectModel(AuditLog.name)
    private readonly auditModel: Model<AuditLog>,
  ) {}

  async record(entry: AuditEntryInput): Promise<void> {
    await this.auditModel.create({
      ...entry,
      changes: entry.changes ?? {},
    });
  }

  async recordMany(entries: AuditEntryInput[]): Promise<void> {
    if (entries.length === 0) return;

    await this.auditModel.insertMany(
      entries.map((entry) => ({
        ...entry,
        changes: entry.changes ?? {},
      })),
    );
  }

  async list(
    organizationId: string,
    query: AuditLogQueryDto,
  ): Promise<PaginatedResult<Record<string, unknown>>> {
    const filter: QueryFilter<AuditLog> = { organizationId };

    if (query.action) filter.action = query.action;
    if (query.resourceType) filter.resourceType = query.resourceType;
    if (query.resourceId) filter.resourceId = query.resourceId;
    if (query.actorId) filter.actorId = query.actorId;

    if (query.from || query.to) {
      filter.createdAt = {
        ...(query.from ? { $gte: new Date(query.from) } : {}),
        ...(query.to ? { $lte: new Date(query.to) } : {}),
      };
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [total, entries] = await Promise.all([
      this.auditModel.countDocuments(filter).exec(),
      this.auditModel
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<AuditLogEntity[]>()
        .exec(),
    ]);

    const items = entries.map((entry) => ({
      id: entry._id.toString(),
      organizationId: entry.organizationId.toString(),
      actorId: entry.actorId.toString(),
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId,
      changes: entry.changes,
      createdAt: entry.createdAt,
    }));

    return buildPaginatedResult(items, page, limit, total);
  }
}
