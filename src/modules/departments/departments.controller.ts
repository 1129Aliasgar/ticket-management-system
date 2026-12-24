import {
  Body,
  Controller,
  Get,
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
import { DepartmentsService } from './departments.service.js';
import {
  AssignDepartmentAgentsDto,
  CreateDepartmentDto,
  ListDepartmentsQueryDto,
  UpdateDepartmentDto,
  UpdateDepartmentStatusDto,
} from './dto/department.dto.js';
import { DepartmentResponseDto } from './dto/department-response.dto.js';

@ApiTags('Departments')
@ApiCookieAuth('resolve_sid')
@Controller('departments')
@RequireOrganization()
export class DepartmentsController {
  constructor(private readonly departmentsService: DepartmentsService) {}

  @Get()
  @Permissions(Permission.DEPARTMENT_READ)
  @ApiOperation({ summary: 'List departments in the active organization' })
  @ApiOkResponse({ type: DepartmentResponseDto, isArray: true })
  list(
    @CurrentActor() actor: ActorContext,
    @Query() query: ListDepartmentsQueryDto,
  ) {
    return this.departmentsService.list(actor, query.includeInactive === true);
  }

  @Get(':id')
  @Permissions(Permission.DEPARTMENT_READ)
  @ApiOperation({ summary: 'Get a department' })
  @ApiOkResponse({ type: DepartmentResponseDto })
  get(@CurrentActor() actor: ActorContext, @Param('id') id: string) {
    return this.departmentsService.get(actor, id);
  }

  @Post()
  @Permissions(Permission.DEPARTMENT_MANAGE)
  @ApiOperation({ summary: 'Create a department (OWNER/ADMIN)' })
  @ApiCreatedResponse({ type: DepartmentResponseDto })
  create(
    @CurrentActor() actor: ActorContext,
    @Body() dto: CreateDepartmentDto,
  ) {
    return this.departmentsService.create(actor, dto);
  }

  @Patch(':id')
  @Permissions(Permission.DEPARTMENT_MANAGE)
  @ApiOperation({ summary: 'Update a department (OWNER/ADMIN)' })
  @ApiOkResponse({ type: DepartmentResponseDto })
  update(
    @CurrentActor() actor: ActorContext,
    @Param('id') id: string,
    @Body() dto: UpdateDepartmentDto,
  ) {
    return this.departmentsService.update(actor, id, dto);
  }

  @Patch(':id/status')
  @Permissions(Permission.DEPARTMENT_MANAGE)
  @ApiOperation({
    summary: 'Activate or deactivate a department (OWNER/ADMIN)',
    description:
      'Inactive departments cannot be referenced by new or updated tickets.',
  })
  @ApiOkResponse({ type: DepartmentResponseDto })
  updateStatus(
    @CurrentActor() actor: ActorContext,
    @Param('id') id: string,
    @Body() dto: UpdateDepartmentStatusDto,
  ) {
    return this.departmentsService.updateStatus(actor, id, dto);
  }

  @Patch(':id/agents')
  @Permissions(Permission.DEPARTMENT_MANAGE)
  @ApiOperation({
    summary: 'Replace the agents assigned to a department (OWNER/ADMIN)',
  })
  @ApiOkResponse({ type: DepartmentResponseDto })
  assignAgents(
    @CurrentActor() actor: ActorContext,
    @Param('id') id: string,
    @Body() dto: AssignDepartmentAgentsDto,
  ) {
    return this.departmentsService.assignAgents(actor, id, dto);
  }
}
