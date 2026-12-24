import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import {
  CurrentAuth,
} from '../../common/decorators/auth.decorators.js';
import type { AuthContext } from '../../common/interfaces/auth-context.interface.js';
import { OrganizationsService } from './organizations.service.js';
import {
  CreateOrganizationDto,
  UpdateOrganizationDto,
  UpdateOrganizationStatusDto,
} from './dto/organization.dto.js';
import {
  OrganizationResponseDto,
  SwitchOrganizationResponseDto,
} from './dto/organization-response.dto.js';

@ApiTags('Organizations')
@ApiCookieAuth('resolve_sid')
@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Post()
  @ApiOperation({
    summary: 'Create an organization',
    description:
      'Creates an organization and makes the caller its OWNER. The new organization becomes the active organization in the current Redis session.',
  })
  @ApiCreatedResponse({ type: OrganizationResponseDto })
  create(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: CreateOrganizationDto,
  ) {
    return this.organizationsService.create(auth, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List organizations the current user is an active member of',
  })
  @ApiOkResponse({ type: OrganizationResponseDto, isArray: true })
  list(@CurrentAuth() auth: AuthContext) {
    return this.organizationsService.listForUser(auth.userId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get organization details' })
  @ApiOkResponse({ type: OrganizationResponseDto })
  get(@Param('id') id: string, @CurrentAuth() auth: AuthContext) {
    return this.organizationsService.getForUser(id, auth);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update organization details or settings (OWNER/ADMIN)',
  })
  @ApiOkResponse({ type: OrganizationResponseDto })
  update(
    @Param('id') id: string,
    @CurrentAuth() auth: AuthContext,
    @Body() dto: UpdateOrganizationDto,
  ) {
    return this.organizationsService.update(id, auth, dto);
  }

  @Patch(':id/status')
  @ApiOperation({
    summary: 'Activate or deactivate an organization (OWNER)',
    description:
      'Deactivated organizations block access to tenant-scoped endpoints for all members until reactivated by an owner.',
  })
  @ApiOkResponse({ type: OrganizationResponseDto })
  updateStatus(
    @Param('id') id: string,
    @CurrentAuth() auth: AuthContext,
    @Body() dto: UpdateOrganizationStatusDto,
  ) {
    return this.organizationsService.updateStatus(id, auth, dto);
  }

  @Post(':id/switch')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Switch the active organization stored in the Redis session',
  })
  @ApiOkResponse({ type: SwitchOrganizationResponseDto })
  switch(
    @Param('id') id: string,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.organizationsService.switchOrganization(id, auth);
  }
}
