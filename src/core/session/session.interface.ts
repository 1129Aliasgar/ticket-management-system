export const SESSION_KEY_PREFIX = 'resolve:session:';
export const USER_SESSIONS_KEY_PREFIX = 'resolve:user-sessions:';
export const SESSION_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SessionData {
  userId: string;
  organizationId: string | null;
  csrfToken: string;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
}
