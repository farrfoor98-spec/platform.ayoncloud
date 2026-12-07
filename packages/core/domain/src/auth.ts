/**
 * Правила входа и регистрации (change add-auth). Чистые функции без базы:
 * сроки и лимиты SMS-кода, тестовый код разработки, пароли, сроки сессий, блокировка входа, роли.
 * Значения — openspec/changes/add-auth/design.md → Open Questions.
 */
import { randomInt } from 'node:crypto';
import type { Role, SessionKind, StaffRole } from '@ayon/types';
import { AppError } from '@ayon/lib-errors';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

// ---- Телефон

/** «+992 93 123-45-67» → «+992931234567». Только таджикские номера; иначе null. */
export function normalizePhone(input: string): string | null {
  const s = input.replace(/[\s()\-]/g, '');
  const m = /^(?:\+?992)(\d{9})$/.exec(s);
  return m ? `+992${m[1]}` : null;
}

/** Номер для логов и SMS-провайдера разработки: +992******67. */
export function maskPhone(phone: string): string {
  return phone.length > 6 ? phone.slice(0, 4) + '*'.repeat(phone.length - 6) + phone.slice(-2) : '***';
}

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

// ---- Пароли

export const PASSWORD_MIN_LENGTH = 12;

export function assertPasswordStrong(password: string): void {
  if ([...password].length < PASSWORD_MIN_LENGTH) throw new AppError('password_too_short', 'password too short', 400, { field: 'password' });
}

// ---- Блокировка входа

export const LOGIN_LOCK = { maxFailures: 5, lockMs: 15 * MIN } as const;

export function isLoginLocked(lockedUntil: Date | null, now: Date): boolean {
  return !!lockedUntil && lockedUntil > now;
}

/** Новое состояние после неудачной попытки (пароль или код из приложения). */
export function registerLoginFailure(failedCount: number, now: Date): { failedLoginCount: number; lockedUntil: Date | null } {
  const n = failedCount + 1;
  return n >= LOGIN_LOCK.maxFailures
    ? { failedLoginCount: 0, lockedUntil: new Date(now.getTime() + LOGIN_LOCK.lockMs) }
    : { failedLoginCount: n, lockedUntil: null };
}

// ---- Сессии

export const SESSION = {
  client: { rememberIdleMs: 30 * DAY, rememberMaxMs: 90 * DAY, browserMaxMs: 12 * HOUR },
  staff: { idleMs: 1 * HOUR, maxMs: 12 * HOUR },
  mfaPendingMs: 5 * MIN,
  touchEveryMs: 5 * MIN,
} as const;

/** Абсолютный предел жизни сессии от момента входа. */
export function sessionHardExpiry(kind: SessionKind, remember: boolean, createdAt: Date): Date {
  const t = createdAt.getTime();
  if (kind === 'mfa_pending') return new Date(t + SESSION.mfaPendingMs);
  if (kind === 'staff') return new Date(t + SESSION.staff.maxMs);
  return new Date(t + (remember ? SESSION.client.rememberMaxMs : SESSION.client.browserMaxMs));
}

/** Сессия действует, если не отозвана, не истекла и не простаивала дольше допустимого. */
export function isSessionAlive(s: { kind: SessionKind; remember: boolean; expiresAt: Date; lastSeenAt: Date; revokedAt: Date | null }, now: Date): boolean {
  if (s.revokedAt || s.expiresAt <= now) return false;
  const idle = now.getTime() - s.lastSeenAt.getTime();
  if (s.kind === 'staff') return idle <= SESSION.staff.idleMs;
  if (s.kind === 'client' && s.remember) return idle <= SESSION.client.rememberIdleMs;
  return true;
}

/** Продлеваем last_seen_at не чаще раза в 5 минут, чтобы не писать в базу на каждый запрос. */
export function shouldTouchSession(lastSeenAt: Date, now: Date): boolean {
  return now.getTime() - lastSeenAt.getTime() >= SESSION.touchEveryMs;
}

// ---- Данные регистрации

export const MIN_CLIENT_AGE = 18;

export function ageOn(birthDate: Date, now: Date): number {
  let age = now.getUTCFullYear() - birthDate.getUTCFullYear();
  const m = now.getUTCMonth() - birthDate.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < birthDate.getUTCDate())) age--;
  return age;
}

export function isValidTaxId(v: string): boolean {
  return /^\d{9}$/.test(v.trim());
}

export function normalizeEmail(v: string): string {
  return v.trim().toLowerCase();
}

// ---- Роли

export const STAFF_ROLES: readonly StaffRole[] = ['engineer', 'accountant', 'moderator', 'admin'];

export function isStaffRole(role: Role): role is StaffRole {
  return (STAFF_ROLES as readonly string[]).includes(role);
}

/** Может ли сессия вида kind с ролью role пройти на маршрут, требующий allowed. */
export function canAccess(kind: SessionKind, role: Role, need: { client?: boolean; staff?: readonly StaffRole[] }): boolean {
  if (need.client) return kind === 'client' && role === 'client';
  if (need.staff) return kind === 'staff' && isStaffRole(role) && need.staff.includes(role);
  return false;
}
