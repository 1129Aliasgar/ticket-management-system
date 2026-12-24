import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import {
  CurrentOrganization,
  Permissions,
  RequireOrganization,
} from '../../common/decorators/auth.decorators.js';
import { Permission } from '../../common/authz/roles.js';
import type { Entity } from '../../common/interfaces/auth-context.interface.js';
import type { Organization } from '../organizations/schemas/organization.schema.js';
import { AuditService } from './audit.service.js';
import { AuditLogQueryDto, AuditLogListResponseDto } from './dto/audit-log.dto.js';

@ApiTags('Audit logs')
@ApiCookieAuth('resolve_sid')
@Controller('audit-logs')
@RequireOrganization()
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @Permissions(Permission.AUDIT_READ)
  @ApiOperation({
    summary: 'List audit logs for the active organization',
    description:
      'Tenant-scoped, read-only audit trail. Audit records cannot be updated or deleted through the API.',
  })
  @ApiOkResponse({
    description: 'Paginated audit log list',
    type: AuditLogListResponseDto,
  })
  list(
    @CurrentOrganization() organization: Entity<Organization>,
    @Query() query: AuditLogQueryDto,
  ) {
    return this.auditService.list(organization._id.toString(), query);
  }
}
