import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';

import { Role } from '../../../common/authz/roles.js';
import {
  Membership,
  type MembershipEntity,
} from '../schemas/membership.schema.js';

@Injectable()
export class MembershipsRepository {
  constructor(
    @InjectModel(Membership.name)
    private readonly membershipModel: Model<Membership>,
  ) {}

  async create(data: {
    organizationId: string;
    userId: string;
    role: Role;
    departmentIds?: Types.ObjectId[];
  }): Promise<MembershipEntity> {
    const membership = await this.membershipModel.create({
      ...data,
      departmentIds: data.departmentIds ?? [],
    });

    return membership.toObject() as MembershipEntity;
  }

  async findByIdInOrganization(
    id: string,
    organizationId: string,
  ): Promise<MembershipEntity | null> {
    return this.membershipModel
      .findOne({ _id: id, organizationId })
      .lean<MembershipEntity>()
      .exec();
  }

  async findByOrganizationAndUser(
    organizationId: string,
    userId: string,
  ): Promise<MembershipEntity | null> {
    return this.membershipModel
      .findOne({ organizationId, userId })
      .lean<MembershipEntity>()
      .exec();
  }

  async findActiveByOrganizationAndUser(
    organizationId: string,
    userId: string,
  ): Promise<MembershipEntity | null> {
    return this.membershipModel
      .findOne({ organizationId, userId, isActive: true })
      .lean<MembershipEntity>()
      .exec();
  }

  async findByOrganization(
    organizationId: string,
    includeInactive = false,
  ): Promise<MembershipEntity[]> {
    return this.membershipModel
      .find({
        organizationId,
        ...(includeInactive ? {} : { isActive: true }),
      })
      .sort({ createdAt: 1 })
      .lean<MembershipEntity[]>()
      .exec();
  }

  async findActiveByUser(userId: string): Promise<MembershipEntity[]> {
    return this.membershipModel
      .find({ userId, isActive: true })
      .sort({ createdAt: 1 })
      .lean<MembershipEntity[]>()
      .exec();
  }

  async countActiveOwners(organizationId: string): Promise<number> {
    return this.membershipModel
      .countDocuments({
        organizationId,
        isActive: true,
        role: Role.OWNER,
      })
      .exec();
  }

  async updateRole(
    id: string,
    role: Role,
    clearDepartments: boolean,
  ): Promise<MembershipEntity | null> {
    return this.membershipModel
      .findOneAndUpdate(
        { _id: id },
        {
          $set: {
            role,
            ...(clearDepartments ? { departmentIds: [] } : {}),
          },
        },
        { returnDocument: 'after' },
      )
      .lean<MembershipEntity>()
      .exec();
  }

  async reactivate(
    id: string,
    role: Role,
  ): Promise<MembershipEntity | null> {
    return this.membershipModel
      .findOneAndUpdate(
        { _id: id },
        {
          $set: {
            role,
            isActive: true,
            deactivatedAt: null,
            departmentIds: [],
          },
        },
        { returnDocument: 'after' },
      )
      .lean<MembershipEntity>()
      .exec();
  }

  async deactivate(id: string): Promise<MembershipEntity | null> {
    return this.membershipModel
      .findOneAndUpdate(
        { _id: id },
        {
          $set: {
            isActive: false,
            deactivatedAt: new Date(),
            departmentIds: [],
          },
        },
        { returnDocument: 'after' },
      )
      .lean<MembershipEntity>()
      .exec();
  }

  async findActiveAgentsWithDepartments(
    organizationId: string,
  ): Promise<MembershipEntity[]> {
    return this.membershipModel
      .find({
        organizationId,
        isActive: true,
        role: { $in: [Role.OWNER, Role.ADMIN, Role.AGENT] },
        'departmentIds.0': { $exists: true },
      })
      .lean<MembershipEntity[]>()
      .exec();
  }

  async findActiveByDepartment(
    organizationId: string,
    departmentId: string,
  ): Promise<MembershipEntity[]> {
    return this.membershipModel
      .find({
        organizationId,
        isActive: true,
        role: { $in: [Role.OWNER, Role.ADMIN, Role.AGENT] },
        departmentIds: departmentId,
      })
      .lean<MembershipEntity[]>()
      .exec();
  }

  async findActiveByUsers(
    organizationId: string,
    userIds: string[],
  ): Promise<MembershipEntity[]> {
    return this.membershipModel
      .find({
        organizationId,
        userId: { $in: userIds },
        isActive: true,
      })
      .lean<MembershipEntity[]>()
      .exec();
  }

  async addDepartmentToUsers(
    organizationId: string,
    userIds: string[],
    departmentId: string,
  ): Promise<void> {
    if (userIds.length === 0) return;

    await this.membershipModel
      .updateMany(
        {
          organizationId,
          userId: { $in: userIds },
          isActive: true,
          role: { $in: [Role.OWNER, Role.ADMIN, Role.AGENT] },
        },
        { $addToSet: { departmentIds: departmentId } },
      )
      .exec();
  }

  async removeDepartmentFromUsers(
    organizationId: string,
    departmentId: string,
    keepUserIds: string[],
  ): Promise<void> {
    await this.membershipModel
      .updateMany(
        {
          organizationId,
          departmentIds: departmentId,
          ...(keepUserIds.length > 0
            ? { userId: { $nin: keepUserIds } }
            : {}),
        },
        { $pull: { departmentIds: departmentId } },
      )
      .exec();
  }
}
