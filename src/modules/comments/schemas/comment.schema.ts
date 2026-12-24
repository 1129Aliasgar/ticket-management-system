import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, type Types } from 'mongoose';

export type CommentEntity = Comment & { _id: Types.ObjectId };

@Schema({
  collection: 'comments',
  timestamps: true,
  versionKey: false,
})
export class Comment {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Organization', required: true })
  organizationId!: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Ticket', required: true })
  ticketId!: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  authorId!: Types.ObjectId;

  @Prop({
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 5000,
  })
  body!: string;

  @Prop({ type: Boolean, default: false })
  isInternal!: boolean;

  @Prop({ type: Date, default: null })
  editedAt!: Date | null;

  @Prop({ type: Date, default: null })
  deletedAt!: Date | null;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null })
  deletedBy!: Types.ObjectId | null;

  createdAt!: Date;

  updatedAt!: Date;
}

export const CommentSchema = SchemaFactory.createForClass(Comment);

CommentSchema.index({
  organizationId: 1,
  ticketId: 1,
  deletedAt: 1,
  createdAt: 1,
});
CommentSchema.index({ organizationId: 1, authorId: 1 });
