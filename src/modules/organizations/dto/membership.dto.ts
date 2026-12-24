import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { Role } from '../../../common/authz/roles.js';

export class AddOrganizationMemberDto {
  @ApiProperty({ example: 'agent@example.com' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ enum: Role, example: Role.AGENT })
  @IsEnum(Role)
  role!: Role;
}

export class UpdateMemberRoleDto {
  @ApiProperty({ enum: Role, example: Role.ADMIN })
  @IsEnum(Role)
  role!: Role;
}

export class ListMembersQueryDto {
  @ApiPropertyOptional({
    example: false,
    description: 'Include deactivated memberships (OWNER/ADMIN only)',
  })
  @IsOptional()
  @Transform(({ value }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  includeInactive?: boolean;
}

export class ListOrganizationsQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(1)
  unused?: string;
}
