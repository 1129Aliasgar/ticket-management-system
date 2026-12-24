import { ApiProperty } from '@nestjs/swagger';
import type { Types } from 'mongoose';
import type { User } from '../schemas/user.schema.js';

type UserResponseSource = Pick<
  User,
  'name' | 'email' | 'isActive' | 'lastLoginAt' | 'createdAt' | 'updatedAt'
> & {
  _id: Types.ObjectId;
};

export class UserResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  lastLoginAt!: Date | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;

  static from(user: UserResponseSource): UserResponseDto {
    return {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      isActive: user.isActive,
      lastLoginAt: user.lastLoginAt ?? null,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }
}
