import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';

import type { Model } from 'mongoose';

import { User, type UserEntity } from '../schemas/user.schema.js';

import type { CreateUser } from '../interfaces/create-user.interface.js';

@Injectable()
export class UsersRepository {
  constructor(
    @InjectModel(User.name)
    private readonly userModel: Model<User>,
  ) {}

  async create(data: CreateUser): Promise<UserEntity> {
    const user = await this.userModel.create(data);
    return user.toObject() as UserEntity;
  }

  async findById(id: string): Promise<UserEntity | null> {
    return this.userModel.findById(id).lean<UserEntity>().exec();
  }

  async findByIdWithPassword(id: string): Promise<UserEntity | null> {
    return this.userModel
      .findById(id)
      .select('+passwordHash')
      .lean<UserEntity>()
      .exec();
  }

  async findByIds(ids: string[]): Promise<UserEntity[]> {
    return this.userModel
      .find({ _id: { $in: ids } })
      .lean<UserEntity[]>()
      .exec();
  }

  async findByEmail(email: string): Promise<UserEntity | null> {
    return this.userModel
      .findOne({
        email: email.trim().toLowerCase(),
      })
      .lean<UserEntity>()
      .exec();
  }

  async findByEmailWithPassword(email: string): Promise<UserEntity | null> {
    return this.userModel
      .findOne({
        email: email.trim().toLowerCase(),
      })
      .select('+passwordHash')
      .lean<UserEntity>()
      .exec();
  }

  async existsByEmail(email: string): Promise<boolean> {
    const result = await this.userModel.exists({
      email: email.trim().toLowerCase(),
    });

    return result !== null;
  }

  async updateLastLogin(id: string) {
    return this.userModel
      .updateOne(
        { _id: id },
        {
          $set: {
            lastLoginAt: new Date(),
          },
        },
      )
      .exec();
  }

  async updatePassword(id: string, passwordHash: string) {
    return this.userModel
      .updateOne(
        { _id: id },
        {
          $set: {
            passwordHash,
            passwordChangedAt: new Date(),
          },
        },
      )
      .exec();
  }
}
