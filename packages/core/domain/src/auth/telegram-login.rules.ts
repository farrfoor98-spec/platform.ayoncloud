import { randomInt } from 'node:crypto';
import { TELEGRAM_LOGIN } from '@ayon/types';

// ---- Вход по коду из Telegram (change add-2fa, spec two-factor → Telegram sign-in)

export function generateTelegramCode(): string {
  return String(randomInt(0, 10 ** TELEGRAM_LOGIN.codeLength)).padStart(TELEGRAM_LOGIN.codeLength, '0');
}

export function telegramCodeExpiresAt(now: Date): Date {
  return new Date(now.getTime() + TELEGRAM_LOGIN.ttlMs);
}

/** Новый код — не чаще раза в минуту на пользователя. */
export function canSendTelegramCode(lastSentAt: Date | null, now: Date): boolean {
  return !lastSentAt || now.getTime() - lastSentAt.getTime() >= TELEGRAM_LOGIN.resendMs;
}

export type TelegramCodeState = 'active' | 'expired' | 'attempts' | 'consumed';

export function telegramCodeState(c: { expiresAt: Date; attempts: number; consumedAt: Date | null }, now: Date): TelegramCodeState {
  if (c.consumedAt) return 'consumed';
  if (c.attempts >= TELEGRAM_LOGIN.maxAttempts) return 'attempts';
  if (c.expiresAt <= now) return 'expired';
  return 'active';
}
