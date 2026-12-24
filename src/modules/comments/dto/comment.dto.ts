import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto.js';

const trimBody = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateCommentDto {
  @ApiProperty({
    example: 'We are investigating the expired token issue.',
    minLength: 1,
    maxLength: 5000,
  })
  @Transform(trimBody)
  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  body!: string;

  @ApiPropertyOptional({
    default: false,
    description:
      'Internal note visible only to OWNER/ADMIN/AGENT. Customers attempting to set true receive 403.',
  })
  @IsOptional()
  @IsBoolean()
  isInternal?: boolean;
}

export class UpdateCommentDto {
  @ApiProperty({ minLength: 1, maxLength: 5000 })
  @Transform(trimBody)
  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  body!: string;
}

export class ListCommentsQueryDto extends PaginationQueryDto {}
