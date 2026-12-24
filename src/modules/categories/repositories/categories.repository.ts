import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, UpdateQuery } from 'mongoose';

import { Category, type CategoryEntity } from '../schemas/category.schema.js';

@Injectable()
export class CategoriesRepository {
  constructor(
    @InjectModel(Category.name)
    private readonly categoryModel: Model<Category>,
  ) {}

  async create(data: {
    organizationId: string;
    name: string;
    description: string;
    createdBy: string;
  }): Promise<CategoryEntity> {
    const category = await this.categoryModel.create(data);
    return category.toObject() as CategoryEntity;
  }

  async findByIdInOrganization(
    id: string,
    organizationId: string,
  ): Promise<CategoryEntity | null> {
    return this.categoryModel
      .findOne({ _id: id, organizationId })
      .lean<CategoryEntity>()
      .exec();
  }

  async findByOrganization(
    organizationId: string,
    includeInactive: boolean,
  ): Promise<CategoryEntity[]> {
    return this.categoryModel
      .find({
        organizationId,
        ...(includeInactive ? {} : { isActive: true }),
      })
      .sort({ createdAt: 1, name: 1 })
      .lean<CategoryEntity[]>()
      .exec();
  }

  async updateByIdInOrganization(
    id: string,
    organizationId: string,
    update: UpdateQuery<Category>,
  ): Promise<CategoryEntity | null> {
    return this.categoryModel
      .findOneAndUpdate({ _id: id, organizationId }, update, {
        returnDocument: 'after',
      })
      .lean<CategoryEntity>()
      .exec();
  }
}
