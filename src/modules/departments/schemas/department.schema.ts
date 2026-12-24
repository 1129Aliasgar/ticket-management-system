import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, type Types } from 'mongoose';

export type DepartmentEntity = Department & { _id: Types.ObjectId };

@Schema({
  collection: 'departments',
  timestamps: true,
  versionKey: false,
})
export class Department {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Organization', required: true })
  organizationId!: Types.ObjectId;

  @Prop({
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 80,
  })
  name!: string;

  @Prop({ type: String, trim: true, maxlength: 500, default: '' })
  description!: string;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  createdBy!: Types.ObjectId;

  createdAt!: Date;

  updatedAt!: Date;
}

export const DepartmentSchema = SchemaFactory.createForClass(Department);

DepartmentSchema.index(
  { organizationId: 1, name: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } },
);
DepartmentSchema.index({ organizationId: 1, isActive: 1, name: 1 });
