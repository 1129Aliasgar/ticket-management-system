import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  TicketPriority,
  TicketStatus,
} from '../../../common/enums/ticket.enums.js';

export class AnalyticsOverviewQueryDto {
  @ApiPropertyOptional({
    default: 7,
    minimum: 1,
    maximum: 90,
    description: 'Number of UTC days included in dailyTrends (including today)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  days: number = 7;
}

export class StatusDistributionItemDto {
  @ApiProperty({ enum: TicketStatus })
  status!: TicketStatus;

  @ApiProperty()
  count!: number;
}

export class PriorityDistributionItemDto {
  @ApiProperty({ enum: TicketPriority })
  priority!: TicketPriority;

  @ApiProperty()
  count!: number;
}

export class DailyTrendItemDto {
  @ApiProperty({ example: '2026-12-25' })
  date!: string;

  @ApiProperty()
  created!: number;

  @ApiProperty()
  resolved!: number;
}

export class ResolutionStatsDto {
  @ApiProperty()
  resolvedCount!: number;

  @ApiProperty({ nullable: true, type: Number })
  averageResolutionTimeMs!: number | null;
}

export class AnalyticsOverviewResponseDto {
  @ApiProperty()
  totalTickets!: number;

  @ApiProperty()
  deletedTickets!: number;

  @ApiProperty()
  openTickets!: number;

  @ApiProperty()
  inProgressTickets!: number;

  @ApiProperty()
  resolvedTickets!: number;

  @ApiProperty()
  closedTickets!: number;

  @ApiProperty()
  reopenedTickets!: number;

  @ApiProperty({ type: [StatusDistributionItemDto] })
  statusDistribution!: StatusDistributionItemDto[];

  @ApiProperty({ type: [PriorityDistributionItemDto] })
  priorityDistribution!: PriorityDistributionItemDto[];

  @ApiProperty({ type: ResolutionStatsDto })
  resolution!: ResolutionStatsDto;

  @ApiProperty({ type: [DailyTrendItemDto] })
  dailyTrends!: DailyTrendItemDto[];

  @ApiProperty()
  generatedAt!: string;
}

export class AgentWorkloadDto {
  @ApiProperty()
  agentId!: string;

  @ApiProperty({ nullable: true, type: String })
  name!: string | null;

  @ApiProperty({ nullable: true, type: String })
  email!: string | null;

  @ApiProperty()
  total!: number;

  @ApiProperty()
  open!: number;

  @ApiProperty()
  inProgress!: number;

  @ApiProperty()
  resolved!: number;

  @ApiProperty()
  closed!: number;

  @ApiProperty()
  reopened!: number;

  @ApiProperty()
  resolvedCount!: number;

  @ApiProperty({ nullable: true, type: Number })
  averageResolutionTimeMs!: number | null;
}

export class AnalyticsAgentsResponseDto {
  @ApiProperty({ type: [AgentWorkloadDto] })
  agents!: AgentWorkloadDto[];

  @ApiProperty()
  unassignedTickets!: number;

  @ApiProperty()
  generatedAt!: string;
}

export class DepartmentWorkloadDto {
  @ApiProperty()
  departmentId!: string;

  @ApiProperty({ nullable: true, type: String })
  name!: string | null;

  @ApiProperty({ nullable: true, type: Boolean })
  isActive!: boolean | null;

  @ApiProperty()
  total!: number;

  @ApiProperty()
  open!: number;

  @ApiProperty()
  inProgress!: number;

  @ApiProperty()
  resolved!: number;

  @ApiProperty()
  closed!: number;

  @ApiProperty()
  reopened!: number;

  @ApiProperty()
  resolvedCount!: number;

  @ApiProperty({ nullable: true, type: Number })
  averageResolutionTimeMs!: number | null;
}

export class AnalyticsDepartmentsResponseDto {
  @ApiProperty({ type: [DepartmentWorkloadDto] })
  departments!: DepartmentWorkloadDto[];

  @ApiProperty()
  unassignedTickets!: number;

  @ApiProperty()
  generatedAt!: string;
}
