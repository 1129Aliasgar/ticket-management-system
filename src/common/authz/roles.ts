export enum Role {
  OWNER = 'OWNER',
  ADMIN = 'ADMIN',
  AGENT = 'AGENT',
  CUSTOMER = 'CUSTOMER',
}

export enum Permission {
  ORGANIZATION_READ = 'organization:read',
  ORGANIZATION_UPDATE = 'organization:update',
  ORGANIZATION_STATUS = 'organization:status',

  MEMBERSHIP_LIST = 'membership:list',
  MEMBERSHIP_MANAGE = 'membership:manage',

  DEPARTMENT_READ = 'department:read',
  DEPARTMENT_MANAGE = 'department:manage',

  CATEGORY_READ = 'category:read',
  CATEGORY_MANAGE = 'category:manage',

  TICKET_READ = 'ticket:read',
  TICKET_CREATE = 'ticket:create',
  TICKET_UPDATE = 'ticket:update',
  TICKET_ASSIGN = 'ticket:assign',
  TICKET_DELETE = 'ticket:delete',
  TICKET_RESTORE = 'ticket:restore',

  COMMENT_READ = 'comment:read',
  COMMENT_CREATE = 'comment:create',
  COMMENT_MODERATE = 'comment:moderate',

  ANALYTICS_READ = 'analytics:read',
  AUDIT_READ = 'audit:read',
}

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  [Role.OWNER]: Object.values(Permission),

  [Role.ADMIN]: Object.values(Permission).filter(
    (permission) => permission !== Permission.ORGANIZATION_STATUS,
  ),

  [Role.AGENT]: [
    Permission.ORGANIZATION_READ,
    Permission.MEMBERSHIP_LIST,
    Permission.DEPARTMENT_READ,
    Permission.CATEGORY_READ,
    Permission.TICKET_READ,
    Permission.TICKET_CREATE,
    Permission.TICKET_UPDATE,
    Permission.TICKET_ASSIGN,
    Permission.COMMENT_READ,
    Permission.COMMENT_CREATE,
    Permission.ANALYTICS_READ,
  ],

  [Role.CUSTOMER]: [
    Permission.ORGANIZATION_READ,
    Permission.DEPARTMENT_READ,
    Permission.CATEGORY_READ,
    Permission.TICKET_READ,
    Permission.TICKET_CREATE,
    Permission.COMMENT_READ,
    Permission.COMMENT_CREATE,
  ],
};

export function roleHasPermissions(
  role: Role,
  permissions: readonly Permission[],
): boolean {
  const granted = ROLE_PERMISSIONS[role];

  return permissions.every((permission) => granted.includes(permission));
}

export const AGENT_ROLES: readonly Role[] = [
  Role.OWNER,
  Role.ADMIN,
  Role.AGENT,
];
