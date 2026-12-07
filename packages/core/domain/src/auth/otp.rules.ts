import { randomInt } from 'node:crypto';
import { MIN } from '../shared/time';

// ---- SMS-код

export const OTP = {
  length: 6,
  ttlMs: 5 * MIN,
  maxAttempts: 5,
  resendIntervalMs: 3 * MIN,
  ipHourlyLimit: 20,
  /** Сколько живёт registrationToken / resetToken после подтверждения номера. */
  tokenTtlMs: 30 * MIN,
} as const;

export function generateOtpCode(): string {
  return String(randomInt(0, 10 ** OTP.length)).padStart(OTP.length, '0');
}

/** Сколько секунд ждать до повторной отправки на номер (0 — можно отправлять). */
export function otpResendWaitSeconds(lastSentAt: Date | null, now: Date): number {
  if (!lastSentAt) return 0;
  const left = lastSentAt.getTime() + OTP.resendIntervalMs - now.getTime();
  return left > 0 ? Math.ceil(left / 1000) : 0;
}

export type OtpCheck = 'ok' | 'invalid' | 'expired';

/**
 * Состояние кода перед проверкой ввода. Истёкший, погашенный или исчерпавший попытки код — 'expired'.
 * matches — совпал ли введённый код (HMAC или тестовый код разработки).
 */
export function checkOtp(c: { expiresAt: Date; attempts: number; consumedAt: Date | null; verifiedAt: Date | null }, matches: boolean, now: Date): { result: OtpCheck; attemptsAfter: number } {
  if (c.consumedAt || c.verifiedAt || c.expiresAt <= now || c.attempts >= OTP.maxAttempts) return { result: 'expired', attemptsAfter: c.attempts };
  if (matches) return { result: 'ok', attemptsAfter: c.attempts };
  const attemptsAfter = c.attempts + 1;
  return { result: attemptsAfter >= OTP.maxAttempts ? 'expired' : 'invalid', attemptsAfter };
}

// ---- Тестовый код разработки

/**
 * Тестовый код из AUTH_DEV_OTP_CODE (обычно 000000). В production не принимается никогда.
 * Возвращает код или null.
 */
export function devOtpCode(env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.NODE_ENV === 'production') return null;
  const c = env.AUTH_DEV_OTP_CODE?.trim();
  return c && /^\d{6}$/.test(c) ? c : null;
}

/** Вызывается при старте API и диспетчеров: тестовый код в production — отказ запуска. */
export function assertNoDevOtpInProduction(env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV === 'production' && env.AUTH_DEV_OTP_CODE) {
    throw new Error('AUTH_DEV_OTP_CODE is set while NODE_ENV=production: refusing to start');
  }
}
