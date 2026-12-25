/** Документы аккаунта (change add-identity-documents, spec identity-documents): загрузка клиентом, показ владельцу, модератору и администратору. */
import { Body, CallHandler, Controller, ExecutionContext, Injectable, Param, PayloadTooLargeException, Res, UploadedFile, UseInterceptors, type NestInterceptor } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { catchError, type Observable } from 'rxjs';
import { AccountDocumentParams, DocumentUploadFields, RegistrationDocumentUploadFields } from '@ayon/schema';
import { DOCUMENT_MAX_BYTES } from '@ayon/types';
import { MODERATOR_ROLES } from '@ayon/domain';
import { AppError } from '@ayon/lib-errors';
import { In, Route, ServiceRoute, parseInput, type RouteIn } from '../../contract';
import { Auth, Client, Public, Staff, type AuthContext } from '../auth/auth.guard';
import type { UploadedFile as File } from '../support/support.service';
import { AccountDocumentsService } from './account-documents.service';

/** Ошибка multer о размере → document_too_large 413 с кодом для словаря. */
@Injectable()
class DocumentUploadErrors implements NestInterceptor {
  intercept(_ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(catchError((e: unknown) => {
      if (e instanceof PayloadTooLargeException) throw new AppError('document_too_large', 'document_too_large', 413);
      throw e;
    }));
  }
}
const documentFile = () => FileInterceptor('file', { limits: { fileSize: DOCUMENT_MAX_BYTES, files: 1 } });

@Controller()
export class AccountDocumentsController {
  constructor(private readonly svc: AccountDocumentsService) {}

  @Public() @Route('POST /v1/auth/register/documents')
  @UseInterceptors(DocumentUploadErrors, documentFile())
  uploadForRegistration(@UploadedFile() file: File | undefined, @Body() body: unknown) {
    return this.svc.uploadForRegistration(parseInput(RegistrationDocumentUploadFields, body), file);
  }

  @Client() @Route('POST /v1/accounts/documents')
  @UseInterceptors(DocumentUploadErrors, documentFile())
  upload(@UploadedFile() file: File | undefined, @Body() body: unknown, @Auth() a: AuthContext) {
    return this.svc.upload({ userId: a.userId }, parseInput(DocumentUploadFields, body).slot, file);
  }

  @Staff(...MODERATOR_ROLES) @Route('GET /v1/admin/accounts/:id/documents')
  list(@In() i: RouteIn<'GET /v1/admin/accounts/:id/documents'>) {
    return this.svc.list(i.params.id);
  }

  /** Свой документ — владельцу аккаунта, остальным 404. */
  @Client() @ServiceRoute('GET', '/v1/accounts/:id/documents/:documentId/file')
  ownFile(@Param() params: unknown, @Auth() a: AuthContext, @Res() res: Response) {
    return this.send(params, a, res);
  }

  /** Содержимое — только по сессии сотрудника, без пересылаемых ссылок; каждый показ — в аудит. */
  @Staff(...MODERATOR_ROLES) @ServiceRoute('GET', '/v1/admin/accounts/:id/documents/:documentId/file')
  file(@Param() params: unknown, @Auth() a: AuthContext, @Res() res: Response) {
    return this.send(params, a, res);
  }

  private async send(params: unknown, a: AuthContext, res: Response) {
    const p = parseInput(AccountDocumentParams, params);
    const { file, body, mime } = await this.svc.file(p.id, p.documentId, { id: a.userId, role: a.role });
    res.set({
      'Content-Type': mime,
      'Content-Length': String(body.length),
      'Content-Disposition': `attachment; filename="document.${file.kind}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
    res.end(body);
  }
}
