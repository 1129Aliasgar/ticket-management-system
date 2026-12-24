import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Redis } from 'ioredis';

import appConfig from '../../config/app.config.js';
import { REDIS_CLIENT } from '../redis/redis.constant.js';
import {
  SESSION_ID_PATTERN,
  SESSION_KEY_PREFIX,
  USER_SESSIONS_KEY_PREFIX,
  type SessionData,
} from './session.interface.js';

export interface SessionWithId extends SessionData {
  sessionId: string;
}

@Injectable()
export class SessionService {
  private readonly logger = new Logger(SessionService.name);

  constructor(
    @Inject(REDIS_CLIENT)
    private readonly redis: Redis,
    @Inject(appConfig.KEY)
    private readonly config: ConfigType<typeof appConfig>,
  ) {}

  private sessionKey(sessionId: string): string {
    return `${SESSION_KEY_PREFIX}${sessionId}`;
  }

  private userSessionsKey(userId: string): string {
    return `${USER_SESSIONS_KEY_PREFIX}${userId}`;
  }

  private ttlSeconds(): number {
    return this.config.sessionTtlSeconds;
  }

  async createSession(
    userId: string,
    organizationId: string | null = null,
  ): Promise<SessionWithId> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.ttlSeconds() * 1000);

    const session: SessionWithId = {
      sessionId: randomUUID(),
      userId,
      organizationId,
      csrfToken: randomBytes(32).toString('hex'),
      createdAt: now.toISOString(),
      lastUsedAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
    };

    await this.persist(session, this.ttlSeconds());
    await this.redis.sadd(this.userSessionsKey(userId), session.sessionId);
    await this.redis.expire(this.userSessionsKey(userId), this.ttlSeconds() * 2);

    return session;
  }

  async getSession(sessionId: string): Promise<SessionWithId | null> {
    if (!SESSION_ID_PATTERN.test(sessionId)) {
      return null;
    }

    const raw = await this.redis.get(this.sessionKey(sessionId));

    if (!raw) {
      return null;
    }

    try {
      const parsed = JSON.parse(raw) as Omit<SessionWithId, 'sessionId'>;
      return { ...parsed, sessionId };
    } catch {
      await this.redis.del(this.sessionKey(sessionId));
      return null;
    }
  }

  async touch(session: SessionWithId): Promise<SessionWithId> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.ttlSeconds() * 1000);

    const updated: SessionWithId = {
      ...session,
      lastUsedAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
    };

    await this.persist(updated, this.ttlSeconds());
    return updated;
  }

  async setActiveOrganization(
    session: SessionWithId,
    organizationId: string,
  ): Promise<SessionWithId> {
    const updated: SessionWithId = { ...session, organizationId };
    return this.touch(updated);
  }

  async rotateSession(
    oldSession: SessionWithId,
    organizationId?: string | null,
  ): Promise<SessionWithId> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.ttlSeconds() * 1000);

    const rotated: SessionWithId = {
      ...oldSession,
      sessionId: randomUUID(),
      csrfToken: randomBytes(32).toString('hex'),
      organizationId:
        organizationId === undefined ? oldSession.organizationId : organizationId,
      lastUsedAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
    };

    await this.persist(rotated, this.ttlSeconds());
    await this.redis.sadd(
      this.userSessionsKey(rotated.userId),
      rotated.sessionId,
    );
    await this.redis.expire(
      this.userSessionsKey(rotated.userId),
      this.ttlSeconds() * 2,
    );
    await this.destroySession(oldSession.sessionId, oldSession.userId);

    return rotated;
  }

  async destroySession(sessionId: string, userId?: string): Promise<boolean> {
    const key = this.sessionKey(sessionId);

    if (userId === undefined) {
      const session = await this.getSession(sessionId);
      userId = session?.userId;
    }

    const removed = await this.redis.del(key);

    if (userId) {
      await this.redis.srem(this.userSessionsKey(userId), sessionId);
    }

    return removed > 0;
  }

  async revokeOwnedSession(
    userId: string,
    targetSessionId: string,
  ): Promise<boolean> {
    if (!SESSION_ID_PATTERN.test(targetSessionId)) {
      return false;
    }

    const session = await this.getSession(targetSessionId);

    if (!session || session.userId !== userId) {
      return false;
    }

    await this.destroySession(targetSessionId, userId);
    return true;
  }

  async revokeAllSessions(
    userId: string,
    exceptSessionId?: string,
  ): Promise<number> {
    const ids = await this.getUserSessionIds(userId);
    let revoked = 0;

    for (const sessionId of ids) {
      if (sessionId === exceptSessionId) {
        continue;
      }

      const removed = await this.redis.del(this.sessionKey(sessionId));

      if (removed > 0) {
        revoked += 1;
      }

      await this.redis.srem(this.userSessionsKey(userId), sessionId);
    }

    return revoked;
  }

  async listSessions(userId: string): Promise<SessionWithId[]> {
    const ids = await this.getUserSessionIds(userId);

    if (ids.length === 0) {
      return [];
    }

    const pipeline = this.redis.pipeline();

    for (const id of ids) {
      pipeline.get(this.sessionKey(id));
    }

    const results = await pipeline.exec();
    const sessions: SessionWithId[] = [];
    const staleIds: string[] = [];

    results?.forEach((entry, index) => {
      const [error, raw] = entry;

      if (error || typeof raw !== 'string') {
        staleIds.push(ids[index]);
        return;
      }

      try {
        const parsed = JSON.parse(raw) as Omit<SessionWithId, 'sessionId'>;
        sessions.push({ ...parsed, sessionId: ids[index] });
      } catch {
        staleIds.push(ids[index]);
      }
    });

    if (staleIds.length > 0) {
      await this.redis.srem(this.userSessionsKey(userId), ...staleIds);
    }

    return sessions.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  async clearActiveOrganizationForUser(
    userId: string,
    organizationId: string,
  ): Promise<void> {
    const sessions = await this.listSessions(userId);

    for (const session of sessions) {
      if (session.organizationId !== organizationId) {
        continue;
      }

      const remaining = Math.floor(
        (new Date(session.expiresAt).getTime() - Date.now()) / 1000,
      );

      if (remaining <= 0) {
        await this.destroySession(session.sessionId, userId);
        continue;
      }

      const updated: SessionWithId = { ...session, organizationId: null };
      await this.persist(updated, remaining);
    }
  }

  verifyCsrfToken(session: SessionData, provided: string | undefined): boolean {
    if (!provided) {
      return false;
    }

    const expected = Buffer.from(session.csrfToken, 'utf8');
    const actual = Buffer.from(provided, 'utf8');

    if (expected.length !== actual.length) {
      return false;
    }

    return timingSafeEqual(expected, actual);
  }

  getSessionIdFromCookie(req: IncomingMessage): string | null {
    const cookieHeader = req.headers.cookie;

    if (!cookieHeader) {
      return null;
    }

    const cookies = this.parseCookies(cookieHeader);
    return cookies[this.config.sessionCookieName] ?? null;
  }

  attachSessionCookie(res: ServerResponse, sessionId: string): void {
    res.setHeader(
      'Set-Cookie',
      this.serializeCookie(sessionId, this.ttlSeconds()),
    );
  }

  clearSessionCookie(res: ServerResponse): void {
    res.setHeader('Set-Cookie', this.serializeCookie('', 0));
  }

  private serializeCookie(value: string, maxAgeSeconds: number): string {
    const parts = [
      `${this.config.sessionCookieName}=${value}`,
      'Path=/',
      'HttpOnly',
      `SameSite=${this.config.cookieSameSite[0].toUpperCase()}${this.config.cookieSameSite.slice(1)}`,
      `Max-Age=${maxAgeSeconds}`,
    ];

    if (this.config.cookieSecure) {
      parts.push('Secure');
    }

    return parts.join('; ');
  }

  private parseCookies(header: string): Record<string, string> {
    const cookies: Record<string, string> = {};

    for (const part of header.split(';')) {
      const index = part.indexOf('=');

      if (index < 0) {
        continue;
      }

      const name = part.slice(0, index).trim();

      if (!name) {
        continue;
      }

      const rawValue = part.slice(index + 1).trim();

      try {
        cookies[name] = decodeURIComponent(rawValue);
      } catch {
        cookies[name] = rawValue;
      }
    }

    return cookies;
  }

  private async persist(
    session: SessionWithId,
    ttlSeconds: number,
  ): Promise<void> {
    const { sessionId, ...data } = session;

    await this.redis.set(
      this.sessionKey(sessionId),
      JSON.stringify(data),
      'EX',
      Math.max(1, ttlSeconds),
    );
  }

  private async getUserSessionIds(userId: string): Promise<string[]> {
    return this.redis.smembers(this.userSessionsKey(userId));
  }
}
