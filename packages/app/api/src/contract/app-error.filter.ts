/** Ошибки → { code, message, details }. Тексты для человека — в @ayon/dictionary по code; непредвиденное — 500 internal, стек только в журнал. */
import { Catch, HttpException, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { AppError } from '@ayon/lib-errors';
import { createLogger } from '@ayon/lib-logger';

const STATUS_CODE: Record<number, string> = { 400: 'validation_failed', 401: 'unauthenticated', 403: 'forbidden', 404: 'not_found', 409: 'conflict' };
const log = createLogger('api');

@Catch()
export class AppErrorFilter implements ExceptionFilter {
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
    log.error('unhandled', e instanceof Error ? { name: e.name, error: e.message, stack: e.stack } : { error: String(e) });
    res.status(500).json({ code: 'internal', message: 'internal error' });
  }
}
