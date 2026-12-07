import { MIN } from '../shared/time';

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
