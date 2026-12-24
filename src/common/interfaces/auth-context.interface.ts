import type { User } from '../../modules/users/schemas/user.schema.js';
import type { Membership } from '../../modules/organizations/schemas/membership.schema.js';
import type { Organization } from '../../modules/organizations/schemas/organization.schema.js';
import type { Types } from 'mongoose';

export type Entity<T> = T & { _id: Types.ObjectId };

export interface AuthContext {
  sessionId: string;
  userId: string;
  csrfToken: string;
  user: Entity<User>;
  organizationId: string | null;
}

export interface MembershipContext {
  membership: Entity<Membership>;
  organization: Entity<Organization>;
}

export interface ActorContext {
  userId: string;
  role: import('../authz/roles.js').Role;
  organizationId: string;
  sessionId: string;
}

export interface PaginatedResult<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}
