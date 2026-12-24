import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, UpdateQuery } from 'mongoose';

import {
  Organization,
  type OrganizationEntity,
} from '../schemas/organization.schema.js';

export interface CreateOrganizationData {
  name: string;
  slug: string;
  description: string;
  isActive: boolean;
  createdBy: string;
  settings: Organization['settings'];
}

@Injectable()
export class OrganizationsRepository {
  constructor(
    @InjectModel(Organization.name)
    private readonly organizationModel: Model<Organization>,
  ) {}

  async create(data: CreateOrganizationData): Promise<OrganizationEntity> {
    const organization = await this.organizationModel.create(data);
    return organization.toObject() as OrganizationEntity;
  }

  async findById(id: string): Promise<OrganizationEntity | null> {
    return this.organizationModel
      .findById(id)
      .lean<OrganizationEntity>()
      .exec();
  }

  async findByIds(ids: string[]): Promise<OrganizationEntity[]> {
    return this.organizationModel
      .find({ _id: { $in: ids } })
      .lean<OrganizationEntity[]>()
      .exec();
  }

  async existsBySlug(slug: string): Promise<boolean> {
    return (await this.organizationModel.exists({ slug })) !== null;
  }

  async updateById(
    id: string,
    update: UpdateQuery<Organization>,
  ): Promise<OrganizationEntity | null> {
    return this.organizationModel
      .findOneAndUpdate({ _id: id }, update, { returnDocument: 'after' })
      .lean<OrganizationEntity>()
      .exec();
  }

  async deleteById(id: string): Promise<void> {
    await this.organizationModel.deleteOne({ _id: id }).exec();
  }
}
