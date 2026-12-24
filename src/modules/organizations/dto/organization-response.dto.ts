import { ApiProperty } from '@nestjs/swagger';
import type { Types } from 'mongoose';
import { Role } from '../../../common/authz/roles.js';
import type { OrganizationSettings } from '../schemas/organization.schema.js';
import type { OrganizationEntity } from '../schemas/organization.schema.js';
import type { MembershipEntity } from '../schemas/membership.schema.js';
import type { UserEntity } from '../../users/schemas/user.schema.js';

export class OrganizationResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  slug!: string;

  @ApiProperty()
  description!: string;

  @ApiProperty({
    example: {
      timezone: 'UTC',
      ticketNumberPrefix: 'TKT',
      defaultPriority: 'MEDIUM',
    },
  })
  settings!: OrganizationSettings;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ enum: Role, description: "Caller's role in this organization" })
  role!: Role;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;
}

export interface OrganizationRecord {
  id: string;
  name: string;
  slug: string;
  description: string;
  settings: OrganizationSettings;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export function toOrganizationRecord(
  organization: OrganizationEntity,
): OrganizationRecord {
  return {
    id: organization._id.toString(),
    name: organization.name,
    slug: organization.slug,
    description: organization.description,
    settings: organization.settings,
    isActive: organization.isActive,
    createdAt: organization.createdAt,
    updatedAt: organization.updatedAt,
  };
}

export function withOrganizationRole(
  record: OrganizationRecord,
  role: Role,
): OrganizationResponseDto {
  return { ...record, role };
}

export class MemberResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  organizationId!: string;

  @ApiProperty()
  userId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty({ enum: Role })
  role!: Role;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ type: [String] })
  departmentIds!: string[];

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  deactivatedAt!: Date | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;

  static from(
    membership: MembershipEntity,
    user: Pick<UserEntity, 'name' | 'email'>,
  ): MemberResponseDto {
    return {
      id: membership._id.toString(),
      organizationId: (membership.organizationId as Types.ObjectId).toString(),
      userId: (membership.userId as Types.ObjectId).toString(),
      name: user.name,
      email: user.email,
      role: membership.role,
      isActive: membership.isActive,
      departmentIds: (membership.departmentIds ?? []).map((id) =>
        id.toString(),
      ),
      deactivatedAt: membership.deactivatedAt,
      createdAt: membership.createdAt,
      updatedAt: membership.updatedAt,
    };
  }
}

export class MembershipActionResponseDto {
  @ApiProperty()
  message!: string;
}

export class SwitchOrganizationResponseDto {
  @ApiProperty()
  activeOrganizationId!: string;

  @ApiProperty({ type: OrganizationResponseDto })
  organization!: OrganizationResponseDto;
}
