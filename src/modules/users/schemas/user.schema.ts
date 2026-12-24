import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

import type { HydratedDocument, Types } from 'mongoose';
export type UserDocument = HydratedDocument<User>;
export type UserEntity = User & { _id: Types.ObjectId };

@Schema({
  collection: 'users',
  timestamps: true,
  versionKey: false,
})
export class User {
  @Prop({
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 100,
  })
  name!: string;

  @Prop({
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    maxlength: 254,
  })
  email!: string;

  @Prop({
    type: String,
    required: true,
    select: false,
  })
  passwordHash!: string;

  @Prop({
    type: Date,
    default: null,
  })
  passwordChangedAt!: Date | null;

  @Prop({
    type: Boolean,
    default: true,
  })
  isActive!: boolean;

  @Prop({
    type: Date,
    default: null,
  })
  lastLoginAt!: Date | null;

  createdAt!: Date;

  updatedAt!: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);

UserSchema.index({ email: 1 }, { unique: true });
