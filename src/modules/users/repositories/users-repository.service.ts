import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';

import type { Model } from 'mongoose';

import { User } from '../schemas/user.schema.js';

import type { CreateUser } from '../interfaces/create-user.interface.js';

@Injectable()
export class UsersRepository {
  constructor(
    @InjectModel(User.name)
    private readonly userModel: Model<User>,
  ) {}

  async create(data: CreateUser) {
    return this.userModel.create(data);
  }

  async findById(id: string) {
    return this.userModel.findById(id).lean().exec();
  }

  async findByEmail(email: string) {
    return this.userModel
      .findOne({
        email: email.trim().toLowerCase(),
      })
      .lean()
      .exec();
  }

  async findByEmailWithPassword(email: string) {
    return this.userModel
      .findOne({
        email: email.trim().toLowerCase(),
      })
      .select('+passwordHash')
      .lean()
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
}
