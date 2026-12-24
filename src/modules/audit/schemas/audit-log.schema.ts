import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, type Types } from 'mongoose';

export type AuditLogEntity = AuditLog & { _id: Types.ObjectId };

export const AuditAction = {
  ORGANIZATION_CREATED: 'organization.created',
  ORGANIZATION_UPDATED: 'organization.updated',
  ORGANIZATION_STATUS_CHANGED: 'organization.status_changed',

  MEMBERSHIP_ADDED: 'membership.added',
  MEMBERSHIP_REACTIVATED: 'membership.reactivated',
  MEMBERSHIP_ROLE_CHANGED: 'membership.role_changed',
  MEMBERSHIP_DEACTIVATED: 'membership.deactivated',

  DEPARTMENT_CREATED: 'department.created',
  DEPARTMENT_UPDATED: 'department.updated',
  DEPARTMENT_STATUS_CHANGED: 'department.status_changed',
  DEPARTMENT_AGENTS_UPDATED: 'department.agents_updated',

  CATEGORY_CREATED: 'category.created',
  CATEGORY_UPDATED: 'category.updated',
  CATEGORY_STATUS_CHANGED: 'category.status_changed',

  TICKET_CREATED: 'ticket.created',
  TICKET_UPDATED: 'ticket.updated',
  TICKET_ASSIGNED: 'ticket.assigned',
  TICKET_STATUS_CHANGED: 'ticket.status_changed',
  TICKET_DELETED: 'ticket.deleted',
  TICKET_RESTORED: 'ticket.restored',

  COMMENT_MODERATED_DELETE: 'comment.moderated_delete',
} as const;

export type AuditActionValue = (typeof AuditAction)[keyof typeof AuditAction];

@Schema({
  collection: 'audit_logs',
  timestamps: { createdAt: true, updatedAt: false },
  versionKey: false,
})
export class AuditLog {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Organization', required: true })
  organizationId!: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  actorId!: Types.ObjectId;

  @Prop({ type: String, required: true, maxlength: 100 })
  action!: string;

  @Prop({ type: String, required: true, maxlength: 50 })
  resourceType!: string;

  @Prop({ type: String, required: true, maxlength: 100 })
  resourceId!: string;

  @Prop({ type: Object, default: {} })
  changes!: Record<string, unknown>;

  createdAt!: Date;
}

export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);

AuditLogSchema.index({ organizationId: 1, createdAt: -1 });
AuditLogSchema.index({
  organizationId: 1,
  resourceType: 1,
  resourceId: 1,
  createdAt: -1,
});
AuditLogSchema.index({ organizationId: 1, action: 1, createdAt: -1 });
AuditLogSchema.index({ organizationId: 1, actorId: 1, createdAt: -1 });
