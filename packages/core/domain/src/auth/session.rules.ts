import type { SessionKind } from '@ayon/types';
import { MIN, HOUR, DAY } from '../shared/time';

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
