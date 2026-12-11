import type { Types } from 'mongoose';
import type { User } from '../schemas/user.schema.js';

type UserResponseSource = Pick<
  User,
  'name' | 'email' | 'isActive' | 'lastLoginAt' | 'createdAt' | 'updatedAt'
> & {
  _id: Types.ObjectId;
};

export class UserResponseDto {
  id!: string;
  name!: string;
  email!: string;
  isActive!: boolean;
  lastLoginAt!: Date | null;
  createdAt!: Date;
  updatedAt!: Date;

  static from(user: UserResponseSource): UserResponseDto {
    return {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      isActive: user.isActive,
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }
}
