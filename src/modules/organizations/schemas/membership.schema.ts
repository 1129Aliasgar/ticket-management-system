import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, type Types } from 'mongoose';
import { Role } from '../../../common/authz/roles.js';

export type MembershipEntity = Membership & { _id: Types.ObjectId };

@Schema({
  collection: 'memberships',
  timestamps: true,
  versionKey: false,
})
export class Membership {
  @Prop({
    type: SchemaTypes.ObjectId,
    ref: 'Organization',
    required: true,
  })
  organizationId!: Types.ObjectId;

  @Prop({
    type: SchemaTypes.ObjectId,
    ref: 'User',
    required: true,
  })
  userId!: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(Role),
    required: true,
  })
  role!: Role;

  @Prop({
    type: Boolean,
    default: true,
  })
  isActive!: boolean;

  @Prop({
    type: [SchemaTypes.ObjectId],
    default: [],
  })
  departmentIds!: Types.ObjectId[];

  @Prop({
    type: Date,
    default: null,
  })
  deactivatedAt!: Date | null;

  createdAt!: Date;

  updatedAt!: Date;
}

export const MembershipSchema = SchemaFactory.createForClass(Membership);

MembershipSchema.index(
  { organizationId: 1, userId: 1 },
  { unique: true },
);
MembershipSchema.index({ userId: 1, isActive: 1 });
MembershipSchema.index({ organizationId: 1, isActive: 1, role: 1 });
MembershipSchema.index({ organizationId: 1, departmentIds: 1, isActive: 1 });
