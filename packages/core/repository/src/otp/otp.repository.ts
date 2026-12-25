import { createHmac, randomBytes } from 'node:crypto';
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { type Db, type Tx, otpChallenges } from '@ayon/db';
import type { Locale, OtpPurpose } from '@ayon/types';
import type { FieldCrypto } from '@ayon/lib-field-crypto';
import { AppError } from '@ayon/lib-errors';
import { OTP, checkOtp, devOtpCode, generateOtpCode, otpResendWaitSeconds } from '@ayon/domain';
import { OutboxRepository } from '../outbox/outbox.repository';
import type { SmsToSend } from './otp.types';

/**
 * SMS-коды подтверждения номера (spec phone-verification).
 * Код хранится только как HMAC; для отправки он кладётся в outbox зашифрованным, а событие удаляется после отправки.
 */
export class OtpRepository {
  constructor(private readonly db: Db, private readonly crypto: FieldCrypto, private readonly key: Buffer, private readonly env: NodeJS.ProcessEnv = process.env) {}

  private hmac(v: string) { return createHmac('sha256', this.key).update(v, 'utf8').digest('base64url'); }
  phoneHash(phone: string) { return this.crypto.blindIndex(phone); }

  /**
   * Создаёт код и событие sms-otp-requested в одной транзакции.
   * Ошибки: otp_resend_wait (429, details.retryAfter в секундах), otp_rate_limited (429).
   */
  async request(v: { phone: string; purpose: OtpPurpose; ip: string | null; locale: Locale; now?: Date }): Promise<void> {
    const now = v.now ?? new Date();
    const phoneHash = this.phoneHash(v.phone);
    await this.db.transaction(async (tx) => {
      // Сериализуем запросы одного номера, чтобы интервал 3 минуты нельзя было обойти параллельными запросами.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${phoneHash}))`);
      const [last] = await tx.select({ createdAt: otpChallenges.createdAt }).from(otpChallenges)
        .where(eq(otpChallenges.phoneHash, phoneHash)).orderBy(desc(otpChallenges.createdAt)).limit(1);
      const wait = otpResendWaitSeconds(last?.createdAt ?? null, now);
      if (wait > 0) throw new AppError('otp_resend_wait', 'resend too early', 429, { retryAfter: wait });
      if (v.ip) {
        const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(otpChallenges)
          .where(and(eq(otpChallenges.ip, v.ip), gt(otpChallenges.createdAt, new Date(now.getTime() - 3_600_000))));
        if (n >= OTP.ipHourlyLimit) throw new AppError('otp_rate_limited', 'too many codes from this ip', 429);
      }
      // Новый код гасит прежние незакрытые коды номера.
      await tx.update(otpChallenges).set({ consumedAt: now })
        .where(and(eq(otpChallenges.phoneHash, phoneHash), isNull(otpChallenges.consumedAt), isNull(otpChallenges.verifiedAt)));
      const code = generateOtpCode();
      const [c] = await tx.insert(otpChallenges).values({
        purpose: v.purpose, phoneHash, codeHash: this.hmac(code), expiresAt: new Date(now.getTime() + OTP.ttlMs), ip: v.ip, createdAt: now,
      }).returning({ id: otpChallenges.id });
      await OutboxRepository.enqueue(tx, 'sms-otp-requested', c.id, {
        purpose: v.purpose, locale: v.locale, phone: this.crypto.encrypt(v.phone), code: this.crypto.encrypt(code),
      });
    });
  }

  /**
   * Проверяет код и выдаёт одноразовый токен (registrationToken / resetToken) на 30 минут.
   * Ошибки: otp_invalid (400), otp_expired (410).
   */
  async verify(v: { phone: string; purpose: OtpPurpose; code: string; now?: Date }): Promise<{ token: string }> {
    const now = v.now ?? new Date();
    const phoneHash = this.phoneHash(v.phone);
    const dev = devOtpCode(this.env);
    const outcome = await this.db.transaction(async (tx) => {
      let [c] = await tx.select().from(otpChallenges)
        .where(and(eq(otpChallenges.phoneHash, phoneHash), eq(otpChallenges.purpose, v.purpose), isNull(otpChallenges.consumedAt)))
        .orderBy(desc(otpChallenges.createdAt)).limit(1).for('update');
      if (!c && dev && v.code === dev) {
        // Разработка: тестовый код подтверждает номер и без отправленного SMS.
        [c] = await tx.insert(otpChallenges).values({ purpose: v.purpose, phoneHash, codeHash: this.hmac(randomBytes(8).toString('hex')), expiresAt: new Date(now.getTime() + OTP.ttlMs), createdAt: now }).returning();
      }
      if (!c) return { error: 'otp_expired' as const };
      const matches = this.hmac(v.code) === c.codeHash || (!!dev && v.code === dev);
      const { result, attemptsAfter } = checkOtp(c, matches, now);
      if (result !== 'ok') {
        await tx.update(otpChallenges).set({ attempts: attemptsAfter, ...(result === 'expired' && !c.consumedAt ? { consumedAt: now } : {}) }).where(eq(otpChallenges.id, c.id));
        return { error: result === 'expired' ? 'otp_expired' as const : 'otp_invalid' as const };
      }
      const token = randomBytes(32).toString('base64url');
      await tx.update(otpChallenges).set({ verifiedAt: now, tokenHash: this.hmac(token), tokenExpiresAt: new Date(now.getTime() + OTP.tokenTtlMs) }).where(eq(otpChallenges.id, c.id));
      return { token };
    });
    // Ошибку бросаем после транзакции, чтобы счётчик попыток сохранился.
    if ('error' in outcome) throw outcome.error === 'otp_expired' ? new AppError('otp_expired', 'code expired', 410) : new AppError('otp_invalid', 'wrong code', 400);
    return outcome;
  }

  /**
   * Гасит токен в транзакции вызывающего (регистрация, восстановление пароля).
   * Номер должен совпасть с подтверждённым. Ошибка — expiredCode (410).
   */
  async consumeToken(tx: Tx, v: { token: string; phone: string; purpose: OtpPurpose; expiredCode: 'registration_expired' | 'reset_expired'; now?: Date }): Promise<void> {
    const now = v.now ?? new Date();
    const [c] = await tx.select().from(otpChallenges)
      .where(and(eq(otpChallenges.tokenHash, this.hmac(v.token)), eq(otpChallenges.purpose, v.purpose))).limit(1).for('update');
    if (!c || c.consumedAt || !c.tokenExpiresAt || c.tokenExpiresAt <= now || c.phoneHash !== this.phoneHash(v.phone)) {
      throw new AppError(v.expiredCode, 'token expired', 410);
    }
    await tx.update(otpChallenges).set({ consumedAt: now }).where(eq(otpChallenges.id, c.id));
  }

  /** Проверяет токен, не гася его: загрузка документов до регистрации (change add-identity-documents). Ошибка — registration_expired (410). */
  async checkRegistrationToken(v: { token: string; phone: string; now?: Date }): Promise<void> {
    const now = v.now ?? new Date();
    const [c] = await this.db.select({ phoneHash: otpChallenges.phoneHash, consumedAt: otpChallenges.consumedAt, tokenExpiresAt: otpChallenges.tokenExpiresAt }).from(otpChallenges)
      .where(and(eq(otpChallenges.tokenHash, this.hmac(v.token)), eq(otpChallenges.purpose, 'register'))).limit(1);
    if (!c || c.consumedAt || !c.tokenExpiresAt || c.tokenExpiresAt <= now || c.phoneHash !== this.phoneHash(v.phone)) {
      throw new AppError('registration_expired', 'token expired', 410);
    }
  }

  /**
   * Для notification-dispatcher: расшифровывает событие sms-otp-requested.
   * null — код уже истёк, погашен или подтверждён: отправлять не нужно.
   */
  async readSmsEvent(challengeId: string, payload: unknown, now = new Date()): Promise<SmsToSend | null> {
    const p = payload as { purpose: OtpPurpose; locale: Locale; phone: string; code: string };
    const [c] = await this.db.select().from(otpChallenges).where(eq(otpChallenges.id, challengeId)).limit(1);
    if (!c || c.consumedAt || c.verifiedAt || c.expiresAt <= now) return null;
    return { challengeId, purpose: p.purpose, locale: p.locale, phone: this.crypto.decrypt(p.phone), code: this.crypto.decrypt(p.code) };
  }
}
