import { createHash, randomBytes } from 'node:crypto';
import { and, eq, isNull, ne } from 'drizzle-orm';
import { type Db, type Tx, sessions, users } from '@ayon/db';
import type { Role, SessionKind } from '@ayon/types';
import { isSessionAlive, sessionHardExpiry, shouldTouchSession } from '@ayon/domain';

export interface SessionInfo { id: string; userId: string; kind: SessionKind; role: Role; remember: boolean; expiresAt: Date }

const hash = (token: string) => createHash('sha256').update(token, 'utf8').digest('base64url');

/** Сессии (spec auth-sessions). Токен отдаётся один раз; в базе — только его SHA-256. */
export class SessionsRepository {
  constructor(private readonly db: Db) {}

  async create(v: { userId: string; kind: SessionKind; remember?: boolean; ip?: string | null; userAgent?: string | null; now?: Date }, tx: Db | Tx = this.db): Promise<{ token: string; id: string; expiresAt: Date }> {
    const now = v.now ?? new Date();
    const token = randomBytes(32).toString('base64url');
    const remember = v.remember ?? false;
    const expiresAt = sessionHardExpiry(v.kind, remember, now);
    const [s] = await tx.insert(sessions).values({
      userId: v.userId, kind: v.kind, tokenHash: hash(token), remember, createdAt: now, lastSeenAt: now, expiresAt,
      ip: v.ip ?? null, userAgent: v.userAgent?.slice(0, 500) ?? null,
    }).returning({ id: sessions.id });
    return { token, id: s.id, expiresAt };
  }

  /** Действующая сессия по токену; заблокированный пользователь — null. Продлевает last_seen_at не чаще раза в 5 минут. */
  async find(token: string, now = new Date()): Promise<SessionInfo | null> {
    const [row] = await this.db.select({ s: sessions, role: users.role, blockedAt: users.blockedAt })
      .from(sessions).innerJoin(users, eq(users.id, sessions.userId))
      .where(eq(sessions.tokenHash, hash(token))).limit(1);
    if (!row || row.blockedAt) return null;
    const s = row.s;
    if (!isSessionAlive({ ...s, kind: s.kind as SessionKind }, now)) return null;
    if (shouldTouchSession(s.lastSeenAt, now)) await this.db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, s.id));
    return { id: s.id, userId: s.userId, kind: s.kind as SessionKind, role: row.role, remember: s.remember, expiresAt: s.expiresAt };
  }

  async revoke(id: string, now = new Date()) {
    await this.db.update(sessions).set({ revokedAt: now }).where(and(eq(sessions.id, id), isNull(sessions.revokedAt)));
  }

  /** Все сессии пользователя (кроме exceptId, если задан): блокировка, смена и сброс пароля. */
  async revokeAllForUser(userId: string, opts: { exceptId?: string; now?: Date } = {}, tx: Db | Tx = this.db) {
    const cond = [eq(sessions.userId, userId), isNull(sessions.revokedAt)];
    if (opts.exceptId) cond.push(ne(sessions.id, opts.exceptId));
    await tx.update(sessions).set({ revokedAt: opts.now ?? new Date() }).where(and(...cond));
  }
}
