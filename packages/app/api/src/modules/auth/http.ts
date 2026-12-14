/** HTTP-обвязка входа: cookie сессий и IP. */
import type { Request, Response } from 'express';

export const CLIENT_COOKIE = 'ayon_sid';
export const STAFF_COOKIE = 'ayon_staff_sid';

export function readCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.cookie;
  if (!raw) return undefined;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

/** maxAge не задан — cookie живёт до закрытия браузера («Запомнить это устройство» не отмечено, админка). */
export function setSessionCookie(res: Response, name: string, token: string, maxAgeMs?: number) {
  res.cookie(name, token, {
    httpOnly: true, sameSite: 'lax', path: '/',
    secure: process.env.NODE_ENV === 'production',
    domain: process.env.COOKIE_DOMAIN || undefined,
    ...(maxAgeMs ? { maxAge: maxAgeMs } : {}),
  });
}

export function clearSessionCookie(res: Response, name: string) {
  res.clearCookie(name, { path: '/', domain: process.env.COOKIE_DOMAIN || undefined });
}

export function clientIp(req: Request): string | null {
  return req.ip ?? req.socket.remoteAddress ?? null;
}

