import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';

import {
  TicketPriority,
  TicketStatus,
} from '../../common/enums/ticket.enums.js';
import { CacheService } from '../../core/cache/cache.service.js';
import { Ticket } from '../tickets/schemas/ticket.schema.js';
import type {
  AnalyticsAgentsResponseDto,
  AnalyticsDepartmentsResponseDto,
  AnalyticsOverviewResponseDto,
  AgentWorkloadDto,
  DepartmentWorkloadDto,
} from './dto/analytics.dto.js';

interface StatusBucket {
  _id: string;
  count: number;
}

interface PriorityBucket {
  _id: string;
  count: number;
}

interface DailyBucket {
  _id: string;
  count: number;
}

interface OverviewFacetResult {
  totals: { totalActive: number; totalDeleted: number }[];
  statuses: StatusBucket[];
  priorities: PriorityBucket[];
  resolution: { count: number; avgMs: number | null }[];
  createdDaily: DailyBucket[];
  resolvedDaily: DailyBucket[];
}

interface WorkloadBucket {
  _id: Types.ObjectId | null;
  total: number;
  open: number;
  inProgress: number;
  resolved: number;
  closed: number;
  reopened: number;
  resolvedCount: number;
  resolutionTotalMs: number;
  lookup?: {
    name?: string;
    email?: string;
    isActive?: boolean;
  };
}

@Injectable()
export class AnalyticsService {
  constructor(
    @InjectModel(Ticket.name)
    private readonly ticketModel: Model<Ticket>,
    private readonly cacheService: CacheService,
  ) {}

  async overview(
    organizationId: string,
    days: number,
  ): Promise<AnalyticsOverviewResponseDto> {
    return this.cacheService.getOrSet(
      organizationId,
      ['analytics', 'overview', String(days)],
      async () => {
        const now = new Date();
        const since = new Date(
          Date.UTC(
            now.getUTCFullYear(),
            now.getUTCMonth(),
            now.getUTCDate() - (days - 1),
          ),
        );

        const [facet] = await this.ticketModel
          .aggregate<OverviewFacetResult>([
            { $match: { organizationId: new Types.ObjectId(organizationId) } },
            {
              $facet: {
                totals: [
                  {
                    $group: {
                      _id: null,
                      totalActive: {
                        $sum: { $cond: [{ $eq: ['$deletedAt', null] }, 1, 0] },
                      },
                      totalDeleted: {
                        $sum: { $cond: [{ $eq: ['$deletedAt', null] }, 0, 1] },
                      },
                    },
                  },
                ],
                statuses: [
                  { $match: { deletedAt: null } },
                  { $group: { _id: '$status', count: { $sum: 1 } } },
                ],
                priorities: [
                  { $match: { deletedAt: null } },
                  { $group: { _id: '$priority', count: { $sum: 1 } } },
                ],
                resolution: [
                  {
                    $match: {
                      deletedAt: null,
                      resolvedAt: { $ne: null },
                    },
                  },
                  {
                    $group: {
                      _id: null,
                      count: { $sum: 1 },
                      avgMs: {
                        $avg: { $subtract: ['$resolvedAt', '$createdAt'] },
                      },
                    },
                  },
                ],
                createdDaily: [
                  {
                    $match: {
                      deletedAt: null,
                      createdAt: { $gte: since },
                    },
                  },
                  {
                    $group: {
                      _id: {
                        $dateToString: {
                          format: '%Y-%m-%d',
                          date: '$createdAt',
                          timezone: 'UTC',
                        },
                      },
                      count: { $sum: 1 },
                    },
                  },
                ],
                resolvedDaily: [
                  {
                    $match: {
                      deletedAt: null,
                      resolvedAt: { $gte: since },
                    },
                  },
                  {
                    $group: {
                      _id: {
                        $dateToString: {
                          format: '%Y-%m-%d',
                          date: '$resolvedAt',
                          timezone: 'UTC',
                        },
                      },
                      count: { $sum: 1 },
                    },
                  },
                ],
              },
            },
          ])
          .exec();

        const totals = facet?.totals?.[0] ?? {
          totalActive: 0,
          totalDeleted: 0,
        };
        const statusMap = new Map(
          (facet?.statuses ?? []).map((bucket) => [bucket._id, bucket.count]),
        );
        const priorityMap = new Map(
          (facet?.priorities ?? []).map((bucket) => [bucket._id, bucket.count]),
        );
        const resolution = facet?.resolution?.[0];
        const createdMap = new Map(
          (facet?.createdDaily ?? []).map((bucket) => [
            bucket._id,
            bucket.count,
          ]),
        );
        const resolvedMap = new Map(
          (facet?.resolvedDaily ?? []).map((bucket) => [
            bucket._id,
            bucket.count,
          ]),
        );

        const dailyTrends: AnalyticsOverviewResponseDto['dailyTrends'] = [];

        for (let index = 0; index < days; index += 1) {
          const date = new Date(since.getTime() + index * 86_400_000)
            .toISOString()
            .slice(0, 10);

          dailyTrends.push({
            date,
            created: createdMap.get(date) ?? 0,
            resolved: resolvedMap.get(date) ?? 0,
          });
        }

        return {
          totalTickets: totals.totalActive,
          deletedTickets: totals.totalDeleted,
          openTickets: statusMap.get(TicketStatus.OPEN) ?? 0,
          inProgressTickets: statusMap.get(TicketStatus.IN_PROGRESS) ?? 0,
          resolvedTickets: statusMap.get(TicketStatus.RESOLVED) ?? 0,
          closedTickets: statusMap.get(TicketStatus.CLOSED) ?? 0,
          reopenedTickets: statusMap.get(TicketStatus.REOPENED) ?? 0,
          statusDistribution: Object.values(TicketStatus).map((status) => ({
            status,
            count: statusMap.get(status) ?? 0,
          })),
          priorityDistribution: Object.values(TicketPriority).map(
            (priority) => ({
              priority,
              count: priorityMap.get(priority) ?? 0,
            }),
          ),
          resolution: {
            resolvedCount: resolution?.count ?? 0,
            averageResolutionTimeMs:
              resolution && resolution.count > 0 && resolution.avgMs !== null
                ? Math.round(resolution.avgMs)
                : null,
          },
          dailyTrends,
          generatedAt: new Date().toISOString(),
        };
      },
    );
  }

  async agents(organizationId: string): Promise<AnalyticsAgentsResponseDto> {
    return this.cacheService.getOrSet(
      organizationId,
      ['analytics', 'agents'],
      async () => {
        const buckets = await this.ticketModel
          .aggregate<WorkloadBucket>([
            {
              $match: {
                organizationId: new Types.ObjectId(organizationId),
                deletedAt: null,
              },
            },
            {
              $group: {
                _id: '$assignedAgentId',
                total: { $sum: 1 },
                open: {
                  $sum: {
                    $cond: [{ $eq: ['$status', TicketStatus.OPEN] }, 1, 0],
                  },
                },
                inProgress: {
                  $sum: {
                    $cond: [
                      { $eq: ['$status', TicketStatus.IN_PROGRESS] },
                      1,
                      0,
                    ],
                  },
                },
                resolved: {
                  $sum: {
                    $cond: [{ $eq: ['$status', TicketStatus.RESOLVED] }, 1, 0],
                  },
                },
                closed: {
                  $sum: {
                    $cond: [{ $eq: ['$status', TicketStatus.CLOSED] }, 1, 0],
                  },
                },
                reopened: {
                  $sum: {
                    $cond: [{ $eq: ['$status', TicketStatus.REOPENED] }, 1, 0],
                  },
                },
                resolvedCount: {
                  $sum: {
                    $cond: [{ $ne: ['$resolvedAt', null] }, 1, 0],
                  },
                },
                resolutionTotalMs: {
                  $sum: {
                    $cond: [
                      { $ne: ['$resolvedAt', null] },
                      { $subtract: ['$resolvedAt', '$createdAt'] },
                      0,
                    ],
                  },
                },
              },
            },
            {
              $lookup: {
                from: 'users',
                localField: '_id',
                foreignField: '_id',
                as: 'user',
              },
            },
            {
              $unwind: {
                path: '$user',
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $project: {
                total: 1,
                open: 1,
                inProgress: 1,
                resolved: 1,
                closed: 1,
                reopened: 1,
                resolvedCount: 1,
                resolutionTotalMs: 1,
                lookup: {
                  name: '$user.name',
                  email: '$user.email',
                },
              },
            },
          ])
          .exec();

        let unassignedTickets = 0;
        const agents: AgentWorkloadDto[] = [];

        for (const bucket of buckets) {
          if (!bucket._id) {
            unassignedTickets = bucket.total;
            continue;
          }

          agents.push({
            agentId: bucket._id.toString(),
            name: bucket.lookup?.name ?? null,
            email: bucket.lookup?.email ?? null,
            total: bucket.total,
            open: bucket.open,
            inProgress: bucket.inProgress,
            resolved: bucket.resolved,
            closed: bucket.closed,
            reopened: bucket.reopened,
            resolvedCount: bucket.resolvedCount,
            averageResolutionTimeMs:
              bucket.resolvedCount > 0
                ? Math.round(bucket.resolutionTotalMs / bucket.resolvedCount)
                : null,
          });
        }

        agents.sort(
          (a, b) =>
            b.total - a.total || (a.name ?? '').localeCompare(b.name ?? ''),
        );

        return {
          agents,
          unassignedTickets,
          generatedAt: new Date().toISOString(),
        };
      },
    );
  }

  async departments(
    organizationId: string,
  ): Promise<AnalyticsDepartmentsResponseDto> {
    return this.cacheService.getOrSet(
      organizationId,
      ['analytics', 'departments'],
      async () => {
        const buckets = await this.ticketModel
          .aggregate<WorkloadBucket>([
            {
              $match: {
                organizationId: new Types.ObjectId(organizationId),
                deletedAt: null,
              },
            },
            {
              $group: {
                _id: '$departmentId',
                total: { $sum: 1 },
                open: {
                  $sum: {
                    $cond: [{ $eq: ['$status', TicketStatus.OPEN] }, 1, 0],
                  },
                },
                inProgress: {
                  $sum: {
                    $cond: [
                      { $eq: ['$status', TicketStatus.IN_PROGRESS] },
                      1,
                      0,
                    ],
                  },
                },
                resolved: {
                  $sum: {
                    $cond: [{ $eq: ['$status', TicketStatus.RESOLVED] }, 1, 0],
                  },
                },
                closed: {
                  $sum: {
                    $cond: [{ $eq: ['$status', TicketStatus.CLOSED] }, 1, 0],
                  },
                },
                reopened: {
                  $sum: {
                    $cond: [{ $eq: ['$status', TicketStatus.REOPENED] }, 1, 0],
                  },
                },
                resolvedCount: {
                  $sum: {
                    $cond: [{ $ne: ['$resolvedAt', null] }, 1, 0],
                  },
                },
                resolutionTotalMs: {
                  $sum: {
                    $cond: [
                      { $ne: ['$resolvedAt', null] },
                      { $subtract: ['$resolvedAt', '$createdAt'] },
                      0,
                    ],
                  },
                },
              },
            },
            {
              $lookup: {
                from: 'departments',
                localField: '_id',
                foreignField: '_id',
                as: 'lookup',
              },
            },
            {
              $unwind: {
                path: '$lookup',
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $project: {
                total: 1,
                open: 1,
                inProgress: 1,
                resolved: 1,
                closed: 1,
                reopened: 1,
                resolvedCount: 1,
                resolutionTotalMs: 1,
                'lookup.name': 1,
                'lookup.isActive': 1,
              },
            },
          ])
          .exec();

        let unassignedTickets = 0;
        const departments: DepartmentWorkloadDto[] = [];

        for (const bucket of buckets) {
          if (!bucket._id) {
            unassignedTickets = bucket.total;
            continue;
          }

          departments.push({
            departmentId: bucket._id.toString(),
            name: bucket.lookup?.name ?? null,
            isActive: bucket.lookup?.isActive ?? null,
            total: bucket.total,
            open: bucket.open,
            inProgress: bucket.inProgress,
            resolved: bucket.resolved,
            closed: bucket.closed,
            reopened: bucket.reopened,
            resolvedCount: bucket.resolvedCount,
            averageResolutionTimeMs:
              bucket.resolvedCount > 0
                ? Math.round(bucket.resolutionTotalMs / bucket.resolvedCount)
                : null,
          });
        }

        departments.sort(
          (a, b) =>
            b.total - a.total || (a.name ?? '').localeCompare(b.name ?? ''),
        );

        return {
          departments,
          unassignedTickets,
          generatedAt: new Date().toISOString(),
        };
      },
    );
  }
}
