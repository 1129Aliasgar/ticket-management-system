import {
  Body,
  Controller,
  Delete,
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

import { CurrentAuth } from '../../common/decorators/auth.decorators.js';
import type { AuthContext } from '../../common/interfaces/auth-context.interface.js';
import { MembershipsService } from './memberships.service.js';
import {
  AddOrganizationMemberDto,
  ListMembersQueryDto,
  UpdateMemberRoleDto,
} from './dto/membership.dto.js';
import { MemberResponseDto } from './dto/organization-response.dto.js';

@ApiTags('Organization members')
@ApiCookieAuth('resolve_sid')
@Controller('organizations/:id/members')
export class MembersController {
  constructor(private readonly membershipsService: MembershipsService) {}

  @Get()
  @ApiOperation({
    summary: 'List organization members (OWNER/ADMIN/AGENT)',
  })
  @ApiOkResponse({ type: MemberResponseDto, isArray: true })
  list(
    @Param('id') id: string,
    @Query() query: ListMembersQueryDto,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.membershipsService.listMembers(
      id,
      auth,
      query.includeInactive === true,
    );
  }

  @Post()
  @ApiOperation({
    summary: 'Add an existing user to the organization (OWNER/ADMIN)',
    description:
      'Adds an existing account by email. Re-adding a previously deactivated member reactivates the membership with the supplied role.',
  })
  @ApiCreatedResponse({ type: MemberResponseDto })
  add(
    @Param('id') id: string,
    @CurrentAuth() auth: AuthContext,
    @Body() dto: AddOrganizationMemberDto,
  ) {
    return this.membershipsService.addMember(id, auth, dto);
  }

  @Patch(':memberId/role')
  @ApiOperation({
    summary: 'Change a member role (OWNER/ADMIN)',
    description:
      'Admins can only switch roles between AGENT and CUSTOMER. Owners can manage any non-self member while keeping at least one active OWNER.',
  })
  @ApiOkResponse({ type: MemberResponseDto })
  changeRole(
    @Param('id') id: string,
    @Param('memberId') memberId: string,
    @CurrentAuth() auth: AuthContext,
    @Body() dto: UpdateMemberRoleDto,
  ) {
    return this.membershipsService.changeRole(id, memberId, auth, dto);
  }

  @Delete(':memberId')
  @ApiOperation({
    summary: 'Deactivate a member (OWNER/ADMIN)',
    description:
      'Soft-removes the membership and clears any active organization context in that user\u2019s Redis sessions.',
  })
  @ApiOkResponse({ type: MemberResponseDto })
  remove(
    @Param('id') id: string,
    @Param('memberId') memberId: string,
    @CurrentAuth() auth: AuthContext,
  ) {
    return this.membershipsService.removeMember(id, memberId, auth);
  }
}
