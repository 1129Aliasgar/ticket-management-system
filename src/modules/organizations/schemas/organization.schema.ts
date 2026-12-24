import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, type Types } from 'mongoose';
import { TicketPriority } from '../../../common/enums/ticket.enums.js';

export type OrganizationEntity = Organization & { _id: Types.ObjectId };

export interface OrganizationSettings {
  timezone: string;
  ticketNumberPrefix: string;
  defaultPriority: TicketPriority;
}

export const DEFAULT_ORGANIZATION_SETTINGS: OrganizationSettings = {
  timezone: 'UTC',
  ticketNumberPrefix: 'TKT',
  defaultPriority: TicketPriority.MEDIUM,
};

@Schema({
  collection: 'organizations',
  timestamps: true,
  versionKey: false,
})
export class Organization {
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
    maxlength: 90,
  })
  slug!: string;

  @Prop({
    type: String,
    trim: true,
    maxlength: 500,
    default: '',
  })
  description!: string;

  @Prop({
    type: Object,
    default: () => ({ ...DEFAULT_ORGANIZATION_SETTINGS }),
  })
  settings!: OrganizationSettings;

  @Prop({
    type: Boolean,
    default: true,
  })
  isActive!: boolean;

  @Prop({
    type: SchemaTypes.ObjectId,
    ref: 'User',
    required: true,
  })
  createdBy!: Types.ObjectId;

  createdAt!: Date;

  updatedAt!: Date;
}

export const OrganizationSchema = SchemaFactory.createForClass(Organization);

OrganizationSchema.index({ slug: 1 }, { unique: true });
OrganizationSchema.index({ createdBy: 1 });
