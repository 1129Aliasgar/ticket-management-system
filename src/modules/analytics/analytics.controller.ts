import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiCookieAuth,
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
import { AnalyticsService } from './analytics.service.js';
import {
  AnalyticsAgentsResponseDto,
  AnalyticsDepartmentsResponseDto,
  AnalyticsOverviewQueryDto,
  AnalyticsOverviewResponseDto,
} from './dto/analytics.dto.js';

@ApiTags('Analytics')
@ApiCookieAuth('resolve_sid')
@Controller('analytics')
@RequireOrganization()
@Permissions(Permission.ANALYTICS_READ)
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('overview')
  @ApiOperation({
    summary: 'Tenant-scoped ticket overview, distributions, resolution time, and daily trends',
    description:
      'Computed with MongoDB aggregation pipelines and cached in Redis per tenant for the cache TTL. Deleted tickets are excluded from status/priority counts and included in deletedTickets.',
  })
  @ApiOkResponse({ type: AnalyticsOverviewResponseDto })
  overview(
    @CurrentActor() actor: ActorContext,
    @Query() query: AnalyticsOverviewQueryDto,
  ) {
    return this.analyticsService.overview(actor.organizationId, query.days ?? 7);
  }

  @Get('agents')
  @ApiOperation({ summary: 'Ticket workload grouped by assigned agent' })
  @ApiOkResponse({ type: AnalyticsAgentsResponseDto })
  agents(@CurrentActor() actor: ActorContext) {
    return this.analyticsService.agents(actor.organizationId);
  }

  @Get('departments')
  @ApiOperation({ summary: 'Ticket workload grouped by department' })
  @ApiOkResponse({ type: AnalyticsDepartmentsResponseDto })
  departments(@CurrentActor() actor: ActorContext) {
    return this.analyticsService.departments(actor.organizationId);
  }
}
