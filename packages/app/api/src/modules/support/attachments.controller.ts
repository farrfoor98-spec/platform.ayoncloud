/**
 * Вложения обращений (change add-support-tickets, spec support → Attachments; design, решения 6, 7, 9).
 * Загрузка — один файл до 10 МБ, формат по содержимому; скачивание — только по подписанной ссылке на 10 минут.
 */
import { CallHandler, Controller, ExecutionContext, Injectable, Param, PayloadTooLargeException, Query, Res, UploadedFile, UseInterceptors, type NestInterceptor } from '@nestjs/common';
import { Route, ServiceRoute, In, parseInput, type RouteIn } from '../../contract';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { catchError, type Observable } from 'rxjs';
import { IdParams } from '@ayon/schema';
import { ATTACHMENT_MAX_BYTES } from '@ayon/types';
import { AppError } from '@ayon/lib-errors';
import { Auth, Public, type AuthContext } from '../auth/auth.guard';

import { SupportService, type UploadedFile as File } from './support.service';

/** Ошибка multer о размере → attachment_too_large 413 с кодом для словаря. */
@Injectable()
class UploadErrors implements NestInterceptor {
  intercept(_ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(catchError((e: unknown) => {
      if (e instanceof PayloadTooLargeException) throw new AppError('attachment_too_large', 'attachment_too_large', 413);
      throw e;
    }));
  }
}

@Controller()
export class AttachmentsController {
  constructor(private readonly support: SupportService) {}

  /** Клиент или сотрудник (engineer, admin): роли проверяются здесь, бухгалтер и модератор файлов не грузят. */
  @Route('POST /v1/attachments')
  @UseInterceptors(UploadErrors, FileInterceptor('file', { limits: { fileSize: ATTACHMENT_MAX_BYTES, files: 1 } }))
  upload(@UploadedFile() file: File | undefined, @Auth() a: AuthContext) {
    if (a.kind !== 'client' && a.role !== 'engineer' && a.role !== 'admin') throw new AppError('forbidden', 'forbidden', 403);
    return this.support.upload(a.userId, file);
  }

  @Route('GET /v1/attachments/:id/url')
  url(@In() i: RouteIn<'GET /v1/attachments/:id/url'>, @Auth() a: AuthContext) {
    return this.support.url(a, i.params.id);
  }

  /** Без сессии: доступ проверен при выдаче ссылки, здесь — подпись и срок. Отдаётся только как файл для сохранения. */
  @Public() @ServiceRoute('GET', '/v1/attachments/:id/download')
  async download(@Param() params: unknown, @Query('exp') exp: string | undefined, @Query('sig') sig: string | undefined, @Res() res: Response) {
    const { file, body, mime } = await this.support.download(parseInput(IdParams, params).id, exp, sig);
    const ascii = file.fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
    res.set({
      'Content-Type': mime,
      'Content-Length': String(body.length),
      'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
    res.end(body);
  }
}
