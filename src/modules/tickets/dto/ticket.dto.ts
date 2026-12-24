import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  TicketPriority,
  TicketSortField,
  SortOrder,
  TicketStatus,
} from '../../../common/enums/ticket.enums.js';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const normalizeTagArray = ({ value }: { value: unknown }) =>
  Array.isArray(value)
    ? value.map((tag) => (typeof tag === 'string' ? tag.trim().toLowerCase() : tag))
    : value;

export class CreateTicketDto {
  @ApiProperty({ example: 'Unable to reset password', minLength: 2, maxLength: 200 })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title!: string;

  @ApiProperty({
    example: 'The reset link returns an expired token error.',
    minLength: 1,
    maxLength: 10000,
  })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(10000)
  description!: string;

  @ApiPropertyOptional({ enum: TicketPriority, default: TicketPriority.MEDIUM })
  @IsOptional()
  @IsEnum(TicketPriority)
  priority?: TicketPriority;

  @ApiProperty({ example: '65f1c2a4b3d4e5f6a7b8c9d0' })
  @IsMongoId()
  departmentId!: string;

  @ApiProperty({ example: '65f1c2a4b3d4e5f6a7b8c9d1' })
  @IsMongoId()
  categoryId!: string;

  @ApiPropertyOptional({
    description:
      'Customer user ID. Only OWNER/ADMIN/AGENT may set another user; CUSTOMER callers always create for themselves.',
  })
  @IsOptional()
  @IsMongoId()
  customerId?: string;

  @ApiPropertyOptional({
    description:
      'Agent user ID. Must be an active agent assigned to the selected department. CUSTOMER callers cannot assign.',
  })
  @IsOptional()
  @IsMongoId()
  assignedAgentId?: string;

  @ApiPropertyOptional({
    type: [String],
    maxItems: 10,
    example: ['password-reset'],
  })
  @IsOptional()
  @Transform(normalizeTagArray)
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @Length(1, 30, { each: true })
  tags?: string[];
}

export class UpdateTicketDto {
  @ApiPropertyOptional({ minLength: 2, maxLength: 200 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ minLength: 1, maxLength: 10000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(10000)
  description?: string;

  @ApiPropertyOptional({ enum: TicketPriority })
  @IsOptional()
  @IsEnum(TicketPriority)
  priority?: TicketPriority;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  departmentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  categoryId?: string;

  @ApiPropertyOptional({ type: [String], maxItems: 10 })
  @IsOptional()
  @Transform(normalizeTagArray)
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @Length(1, 30, { each: true })
  tags?: string[];

  @ApiProperty({
    description: 'Optimistic concurrency version from the last read',
    minimum: 0,
  })
  @IsInt()
  @Min(0)
  version!: number;
}

export class AssignTicketDto {
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Agent user ID, or null to unassign',
  })
  @ValidateIf((_object, value) => value !== null)
  @IsMongoId()
  assignedAgentId!: string | null;

  @ApiProperty({ minimum: 0 })
  @IsInt()
  @Min(0)
  version!: number;
}

export class ChangeTicketStatusDto {
  @ApiProperty({ enum: TicketStatus })
  @IsEnum(TicketStatus)
  status!: TicketStatus;

  @ApiProperty({ minimum: 0 })
  @IsInt()
  @Min(0)
  version!: number;
}

export class BulkAssignTicketsDto {
  @ApiProperty({
    type: [String],
    maxItems: 100,
    description: 'Unique ticket IDs from the active organization',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsMongoId({ each: true })
  ticketIds!: string[];

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Agent user ID, or null to unassign',
  })
  @ValidateIf((_object, value) => value !== null)
  @IsMongoId()
  assignedAgentId!: string | null;
}

export class ListTicketsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: TicketStatus })
  @IsOptional()
  @IsEnum(TicketStatus)
  status?: TicketStatus;

  @ApiPropertyOptional({ enum: TicketPriority })
  @IsOptional()
  @IsEnum(TicketPriority)
  priority?: TicketPriority;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  departmentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  assignedAgentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  customerId?: string;

  @ApiPropertyOptional({ example: 'TKT-000001' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(32)
  ticketNumber?: string;

  @ApiPropertyOptional({ example: 'password-reset' })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @MaxLength(30)
  tag?: string;

  @ApiPropertyOptional({
    description: 'Full-text search over title, description, and tags',
    maxLength: 100,
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    default: false,
    description: 'Include soft-deleted tickets (OWNER/ADMIN only)',
  })
  @IsOptional()
  @Transform(({ value }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  includeDeleted?: boolean;

  @ApiPropertyOptional({
    enum: TicketSortField,
    default: TicketSortField.CREATED_AT,
  })
  @IsOptional()
  @IsEnum(TicketSortField)
  sortBy?: TicketSortField;

  @ApiPropertyOptional({ enum: SortOrder, default: SortOrder.DESC })
  @IsOptional()
  @IsEnum(SortOrder)
  sortOrder?: SortOrder;
}
