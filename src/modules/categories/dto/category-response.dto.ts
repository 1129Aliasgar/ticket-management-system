import { ApiProperty } from '@nestjs/swagger';
import type { Types } from 'mongoose';
import type { CategoryEntity } from '../schemas/category.schema.js';

export class CategoryResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  organizationId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  description!: string;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;

  static from(category: CategoryEntity): CategoryResponseDto {
    return {
      id: category._id.toString(),
      organizationId: (category.organizationId as Types.ObjectId).toString(),
      name: category.name,
      description: category.description ?? '',
      isActive: category.isActive,
      createdAt: category.createdAt,
      updatedAt: category.updatedAt,
    };
  }
}
