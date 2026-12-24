import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, UpdateQuery } from 'mongoose';

import {
  Department,
  type DepartmentEntity,
} from '../schemas/department.schema.js';

@Injectable()
export class DepartmentsRepository {
  constructor(
    @InjectModel(Department.name)
    private readonly departmentModel: Model<Department>,
  ) {}

  async create(data: {
    organizationId: string;
    name: string;
    description: string;
    createdBy: string;
  }): Promise<DepartmentEntity> {
    const department = await this.departmentModel.create(data);
    return department.toObject() as DepartmentEntity;
  }

  async findByIdInOrganization(
    id: string,
    organizationId: string,
  ): Promise<DepartmentEntity | null> {
    return this.departmentModel
      .findOne({ _id: id, organizationId })
      .lean<DepartmentEntity>()
      .exec();
  }

  async findByOrganization(
    organizationId: string,
    includeInactive: boolean,
  ): Promise<DepartmentEntity[]> {
    return this.departmentModel
      .find({
        organizationId,
        ...(includeInactive ? {} : { isActive: true }),
      })
      .sort({ createdAt: 1, name: 1 })
      .lean<DepartmentEntity[]>()
      .exec();
  }

  async updateByIdInOrganization(
    id: string,
    organizationId: string,
    update: UpdateQuery<Department>,
  ): Promise<DepartmentEntity | null> {
    return this.departmentModel
      .findOneAndUpdate({ _id: id, organizationId }, update, {
        returnDocument: 'after',
      })
      .lean<DepartmentEntity>()
      .exec();
  }
}
