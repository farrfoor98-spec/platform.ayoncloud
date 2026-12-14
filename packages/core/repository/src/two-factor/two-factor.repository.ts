import { createHash, randomBytes } from 'node:crypto';
import { and, count, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import { type Db, type Tx, backupCodes, telegramLinkTokens, telegramLinks, telegramLoginCodes, users } from '@ayon/db';
import { TELEGRAM_LINK_TTL_MS } from '@ayon/types';
import type { FieldCrypto } from '@ayon/lib-field-crypto';
import { canSendTelegramCode, generateBackupCodes, normalizeBackupCode, telegramCodeExpiresAt, telegramCodeState } from '@ayon/domain';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/**
 * Новый набор резервных кодов вместо прежнего (spec two-factor → Backup codes issued on enable).
 * Хранится только HMAC нормализованного кода; сами коды возвращаются один раз.
 */
export async function replaceBackupCodes(tx: Tx, crypto: FieldCrypto, userId: string): Promise<string[]> {
  const codes = generateBackupCodes();
  await tx.delete(backupCodes).where(eq(backupCodes.userId, userId));
  await tx.insert(backupCodes).values(codes.map((c) => ({ userId, codeHash: crypto.blindIndex(normalizeBackupCode(c)!) })));
  return codes;
}

export async function dropBackupCodes(tx: Tx, userId: string): Promise<void> {
  await tx.delete(backupCodes).where(eq(backupCodes.userId, userId));
}

export type BackupCodeResult = 'ok' | 'used' | 'invalid';
export type TelegramVerifyResult = { status: 'ok' | 'invalid' | 'attempts' | 'expired'; userId: string } | { status: 'unknown' };

/**
 * Второй фактор сверх кода из приложения (change add-2fa): резервные коды, привязка Telegram и коды входа из бота.
 * Коды — только HMAC (FIELD_INDEX_KEY), идентификатор чата — зашифрован, поиск по нему — слепой индекс.
 */
export class TwoFactorRepository {
  constructor(private readonly db: Db, private readonly crypto: FieldCrypto) {}

  // ---- Резервные коды

  async issueBackupCodes(userId: string): Promise<string[]> {
    return this.db.transaction((tx) => replaceBackupCodes(tx, this.crypto, userId));
  }

  /** Один раз: UPDATE … WHERE used_at IS NULL — из двух одновременных попыток проходит одна. */
  async useBackupCode(userId: string, input: string, now = new Date()): Promise<BackupCodeResult> {
    const norm = normalizeBackupCode(input);
    if (!norm) return 'invalid';
    const hash = this.crypto.blindIndex(norm);
    const [used] = await this.db.update(backupCodes).set({ usedAt: now })
      .where(and(eq(backupCodes.userId, userId), eq(backupCodes.codeHash, hash), isNull(backupCodes.usedAt))).returning({ id: backupCodes.id });
    if (used) return 'ok';
    const [known] = await this.db.select({ id: backupCodes.id }).from(backupCodes).where(and(eq(backupCodes.userId, userId), eq(backupCodes.codeHash, hash))).limit(1);
    return known ? 'used' : 'invalid';
  }

  /** Для «Безопасности»: сколько резервных кодов осталось (null — защита выключена) и привязан ли Telegram. */
  async status(userId: string): Promise<{ backupCodesLeft: number | null; telegramLinked: boolean }> {
    const [u] = await this.db.select({ enabled: users.totpEnabledAt }).from(users).where(eq(users.id, userId)).limit(1);
    const [left] = await this.db.select({ n: count() }).from(backupCodes).where(and(eq(backupCodes.userId, userId), isNull(backupCodes.usedAt)));
    const [link] = await this.db.select({ u: telegramLinks.userId }).from(telegramLinks).where(eq(telegramLinks.userId, userId)).limit(1);
    return { backupCodesLeft: u?.enabled ? Number(left?.n ?? 0) : null, telegramLinked: !!link };
  }

  // ---- Привязка Telegram

  /** Одноразовый токен для ссылки t.me/<бот>?start=<токен>, 15 минут; хранится только SHA-256. */
  async createLinkToken(userId: string, now = new Date()): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.db.transaction(async (tx) => {
      await tx.delete(telegramLinkTokens).where(eq(telegramLinkTokens.userId, userId));
      await tx.insert(telegramLinkTokens).values({ tokenHash: sha256(token), userId, expiresAt: new Date(now.getTime() + TELEGRAM_LINK_TTL_MS) });
    });
    return token;
  }

  /**
   * «/start <токен>» от бота: живой токен привязывает чат к пользователю. Чат, привязанный к другому пользователю, переходит.
   * Возвращает id пользователя или null (токен не найден или устарел).
   */
  async consumeLinkToken(token: string, chatId: string, now = new Date()): Promise<string | null> {
    return this.db.transaction(async (tx) => {
      const [t] = await tx.delete(telegramLinkTokens).where(eq(telegramLinkTokens.tokenHash, sha256(token))).returning();
      if (!t || t.expiresAt <= now) return null;
      const chatHash = this.crypto.blindIndex(chatId);
      await tx.delete(telegramLinks).where(and(eq(telegramLinks.chatIdHash, chatHash), ne(telegramLinks.userId, t.userId)));
      await tx.insert(telegramLinks).values({ userId: t.userId, chatIdEncrypted: this.crypto.encrypt(chatId), chatIdHash: chatHash, linkedAt: now })
        .onConflictDoUpdate({ target: telegramLinks.userId, set: { chatIdEncrypted: this.crypto.encrypt(chatId), chatIdHash: chatHash, linkedAt: now } });
      return t.userId;
    });
  }

  async unlink(userId: string): Promise<void> {
    await this.db.delete(telegramLinks).where(eq(telegramLinks.userId, userId));
  }

  async chatIdOf(userId: string): Promise<string | null> {
    const [l] = await this.db.select({ c: telegramLinks.chatIdEncrypted }).from(telegramLinks).where(eq(telegramLinks.userId, userId)).limit(1);
    return l ? this.crypto.decrypt(l.c) : null;
  }

  // ---- Коды входа из Telegram

  /** Можно ли отправить новый код (не чаще раза в минуту). */
  async canSendLoginCode(userId: string, now = new Date()): Promise<boolean> {
    const [last] = await this.db.select({ at: telegramLoginCodes.createdAt }).from(telegramLoginCodes)
      .where(eq(telegramLoginCodes.userId, userId)).orderBy(desc(telegramLoginCodes.createdAt)).limit(1);
    return canSendTelegramCode(last?.at ?? null, now);
  }

  /** Сохраняется только после успешной отправки ботом. Прежние неиспользованные коды гасятся. */
  async saveLoginCode(userId: string, code: string, now = new Date()): Promise<string> {
    return this.db.transaction(async (tx) => {
      await tx.update(telegramLoginCodes).set({ consumedAt: now }).where(and(eq(telegramLoginCodes.userId, userId), isNull(telegramLoginCodes.consumedAt)));
      const [c] = await tx.insert(telegramLoginCodes).values({ userId, codeHash: this.crypto.blindIndex(code), expiresAt: telegramCodeExpiresAt(now), createdAt: now })
        .returning({ id: telegramLoginCodes.id });
      return c.id;
    });
  }

  /** Проверка под FOR UPDATE: неверный код +1 попытка; пятая ошибка закрывает код. */
  async verifyLoginCode(id: string, code: string, now = new Date()): Promise<TelegramVerifyResult> {
    return this.db.transaction(async (tx) => {
      const [c] = await tx.select().from(telegramLoginCodes).where(eq(telegramLoginCodes.id, id)).for('update');
      if (!c) return { status: 'unknown' };
      const state = telegramCodeState(c, now);
      if (state === 'consumed' || state === 'expired') return { status: 'expired', userId: c.userId };
      if (state === 'attempts') return { status: 'attempts', userId: c.userId };
      if (/^\d{6}$/.test(code) && this.crypto.blindIndex(code) === c.codeHash) {
        await tx.update(telegramLoginCodes).set({ consumedAt: now }).where(eq(telegramLoginCodes.id, id));
        return { status: 'ok', userId: c.userId };
      }
      const [n] = await tx.update(telegramLoginCodes).set({ attempts: sql`${telegramLoginCodes.attempts} + 1` }).where(eq(telegramLoginCodes.id, id)).returning({ attempts: telegramLoginCodes.attempts });
      return { status: telegramCodeState({ ...c, attempts: n.attempts }, now) === 'attempts' ? 'attempts' : 'invalid', userId: c.userId };
    });
  }
}
