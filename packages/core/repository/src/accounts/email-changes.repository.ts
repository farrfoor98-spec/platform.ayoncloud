import { createHash, randomBytes } from 'node:crypto';
import { and, desc, eq, gt, isNull, ne } from 'drizzle-orm';
import { type Db, auditLog, emailChanges, users } from '@ayon/db';
import type { FieldCrypto } from '@ayon/lib-field-crypto';
import { AppError, NotFoundError } from '@ayon/lib-errors';
import { normalizeEmail } from '@ayon/domain';
import { OutboxRepository } from '../outbox/outbox.repository';
import { isUniqueViolation as isUnique } from '../shared/pg-errors';
import type { PendingEmailChange } from './accounts.types';

export const EMAIL_CHANGE_TTL_MS = 24 * 60 * 60 * 1000;

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const taken = () => new AppError('email_taken', 'email taken', 409, { fields: { newEmail: 'email_taken' } });

/**
 * Смена почты с подтверждением (spec account-profile → Email change request / confirmation, design решение 1).
 * Токен уходит только в письмо: в outbox — id запроса, в базе — хеш и шифротекст.
 */
export class EmailChangesRepository {
  constructor(private readonly db: Db, private readonly crypto: FieldCrypto) {}

  /**
   * Запрос: пароль уже проверен вызывающим, формат адреса — тоже. 400 email_same, 409 email_taken.
   * Прежние открытые запросы отменяются; событие email-change-requested — в той же транзакции.
   */
  async request(userId: string, newEmailRaw: string, now = new Date()): Promise<PendingEmailChange> {
    const newEmail = normalizeEmail(newEmailRaw);
    return this.db.transaction(async (tx) => {
      const [u] = await tx.select({ email: users.email }).from(users).where(eq(users.id, userId)).for('update').limit(1);
      if (!u) throw new NotFoundError('user');
      if (u.email === newEmail) throw new AppError('email_same', 'same email', 400, { fields: { newEmail: 'email_same' } });
      const [other] = await tx.select({ id: users.id }).from(users).where(and(eq(users.email, newEmail), ne(users.id, userId))).limit(1);
      if (other) throw taken();
      await tx.update(emailChanges).set({ cancelledAt: now })
        .where(and(eq(emailChanges.userId, userId), isNull(emailChanges.confirmedAt), isNull(emailChanges.cancelledAt)));
      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(now.getTime() + EMAIL_CHANGE_TTL_MS);
      const [row] = await tx.insert(emailChanges).values({
        userId, oldEmail: u.email, newEmail, tokenHash: sha256(token), tokenEncrypted: this.crypto.encrypt(token), expiresAt, createdAt: now,
      }).returning({ id: emailChanges.id });
      await OutboxRepository.enqueue(tx, 'email-change-requested', row.id);
      await tx.insert(auditLog).values({ actorId: userId, action: 'user.email_change.requested', entity: 'user', entityId: userId });
      return { newEmail, expiresAt };
    });
  }

  /** Открытый запрос пользователя (для «Ждём подтверждения …»). */
  async pending(userId: string, now = new Date()): Promise<PendingEmailChange | null> {
    const [r] = await this.db.select({ newEmail: emailChanges.newEmail, expiresAt: emailChanges.expiresAt }).from(emailChanges)
      .where(and(eq(emailChanges.userId, userId), isNull(emailChanges.confirmedAt), isNull(emailChanges.cancelledAt), gt(emailChanges.expiresAt, now)))
      .orderBy(desc(emailChanges.createdAt)).limit(1);
    return r ?? null;
  }

  /**
   * Подтверждение по ссылке: один раз и до срока, иначе 400 email_change_expired; адрес занят — 409 email_taken.
   * Сессии не трогаются; на старый адрес — событие email-changed.
   */
  async confirm(token: string, now = new Date()): Promise<{ userId: string; email: string }> {
    const expired = () => new AppError('email_change_expired', 'email change expired', 400);
    if (!token) throw expired();
    try {
      return await this.db.transaction(async (tx) => {
        const [r] = await tx.select().from(emailChanges).where(eq(emailChanges.tokenHash, sha256(token))).for('update').limit(1);
        if (!r || r.confirmedAt || r.cancelledAt || r.expiresAt <= now) throw expired();
        const [other] = await tx.select({ id: users.id }).from(users).where(and(eq(users.email, r.newEmail), ne(users.id, r.userId))).limit(1);
        if (other) throw taken();
        await tx.update(users).set({ email: r.newEmail, updatedAt: now }).where(eq(users.id, r.userId));
        await tx.update(emailChanges).set({ confirmedAt: now }).where(eq(emailChanges.id, r.id));
        await OutboxRepository.enqueue(tx, 'email-changed', r.id);
        await tx.insert(auditLog).values({ actorId: r.userId, action: 'user.email_change.confirmed', entity: 'user', entityId: r.userId });
        return { userId: r.userId, email: r.newEmail };
      });
    } catch (e) {
      if (isUnique(e, 'users_email_unique')) throw taken();
      throw e;
    }
  }
}
