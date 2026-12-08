/** HTTP-обвязка входа: cookie сессий, IP, разбор тела по zod-схеме, фильтр ошибок. */
import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { ZodTypeAny, z } from 'zod';
import { AppError } from '@ayon/lib-errors';
import { createLogger } from '@ayon/lib-logger';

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

/** Код ошибки поля, заданный в схеме (`.max(60, { message: 'launch_note_too_long' })`); обычные тексты zod — не коды. */
const FIELD_CODE = /^[a-z][a-z0-9_]*$/;

/** Разбор тела по схеме из @ayon/schema. Ошибка формы — validation_failed с полем → код из схемы или field_required. */
export function parse<T extends ZodTypeAny>(schema: T, value: unknown): z.output<T> {
  const r = schema.safeParse(value ?? {});
  if (r.success) return r.data;
  const fields: Record<string, string> = {};
  for (const i of r.error.issues) fields[i.path.join('.') || '_'] = FIELD_CODE.test(i.message) ? i.message : 'field_required';
  throw new AppError('validation_failed', 'invalid request', 400, { fields });
}

const STATUS_CODE: Record<number, string> = { 400: 'validation_failed', 401: 'unauthenticated', 403: 'forbidden', 404: 'not_found', 409: 'conflict' };
const log = createLogger('api');

/** Ошибки → { code, message, details }. Тексты для человека — в @ayon/dictionary по code. */
@Catch()
export class ApiErrorFilter implements ExceptionFilter {
  catch(e: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (e instanceof AppError) {
      res.status(e.status).json({ code: e.code, message: e.message, ...(e.details !== undefined ? { details: e.details } : {}) });
      return;
    }
    if (e instanceof HttpException) {
      const status = e.getStatus();
      res.status(status).json({ code: STATUS_CODE[status] ?? 'error', message: e.message });
      return;
    }
    log.error('unhandled', { error: e instanceof Error ? e.message : String(e) });
    res.status(500).json({ code: 'internal', message: 'internal error' });
  }
}
