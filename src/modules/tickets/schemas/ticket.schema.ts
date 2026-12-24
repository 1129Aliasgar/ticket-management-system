import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, type Types } from 'mongoose';
import { TicketPriority, TicketStatus } from '../../../common/enums/ticket.enums.js';

export type TicketEntity = Ticket & { _id: Types.ObjectId };

@Schema({
  collection: 'tickets',
  timestamps: true,
  versionKey: false,
})
export class Ticket {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Organization', required: true })
  organizationId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true, maxlength: 32 })
  ticketNumber!: string;

  @Prop({
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 200,
  })
  title!: string;

  @Prop({
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 10000,
  })
  description!: string;

  @Prop({
    type: String,
    enum: Object.values(TicketPriority),
    default: TicketPriority.MEDIUM,
  })
  priority!: TicketPriority;

  @Prop({
    type: String,
    enum: Object.values(TicketStatus),
    default: TicketStatus.OPEN,
  })
  status!: TicketStatus;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Department', required: true })
  departmentId!: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Category', required: true })
  categoryId!: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  customerId!: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  createdBy!: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null })
  assignedAgentId!: Types.ObjectId | null;

  @Prop({ type: [String], default: [] })
  tags!: string[];

  @Prop({ type: Number, default: 0 })
  version!: number;

  @Prop({ type: Date, default: null })
  resolvedAt!: Date | null;

  @Prop({ type: Date, default: null })
  closedAt!: Date | null;

  @Prop({ type: Date, default: null })
  reopenedAt!: Date | null;

  @Prop({ type: Date, default: null })
  deletedAt!: Date | null;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null })
  deletedBy!: Types.ObjectId | null;

  createdAt!: Date;

  updatedAt!: Date;
}

export const TicketSchema = SchemaFactory.createForClass(Ticket);

TicketSchema.index({ organizationId: 1, ticketNumber: 1 }, { unique: true });
TicketSchema.index({ organizationId: 1, deletedAt: 1, status: 1, createdAt: -1 });
TicketSchema.index({
  organizationId: 1,
  deletedAt: 1,
  assignedAgentId: 1,
  status: 1,
});
TicketSchema.index({
  organizationId: 1,
  deletedAt: 1,
  departmentId: 1,
  status: 1,
});
TicketSchema.index({
  organizationId: 1,
  deletedAt: 1,
  customerId: 1,
  createdAt: -1,
});
TicketSchema.index({ organizationId: 1, deletedAt: 1, categoryId: 1 });
TicketSchema.index({
  organizationId: 1,
  deletedAt: 1,
  priority: 1,
  createdAt: -1,
});
TicketSchema.index({ organizationId: 1, deletedAt: 1, createdAt: -1 });
TicketSchema.index(
  { organizationId: 1, title: 'text', description: 'text', tags: 'text' },
  { name: 'ticket_text_search' },
);
