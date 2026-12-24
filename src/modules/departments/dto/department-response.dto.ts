import { ApiProperty } from '@nestjs/swagger';
import type { Types } from 'mongoose';
import type { DepartmentEntity } from '../schemas/department.schema.js';

export class DepartmentResponseDto {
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

  @ApiProperty({
    type: [String],
    description: 'Member user IDs currently assigned to this department',
  })
  agentIds!: string[];

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;

  static from(
    department: DepartmentEntity,
    agentIds: string[],
  ): DepartmentResponseDto {
    return {
      id: department._id.toString(),
      organizationId: (
        department.organizationId as Types.ObjectId
      ).toString(),
      name: department.name,
      description: department.description ?? '',
      isActive: department.isActive,
      agentIds,
      createdAt: department.createdAt,
      updatedAt: department.updatedAt,
    };
  }
}
