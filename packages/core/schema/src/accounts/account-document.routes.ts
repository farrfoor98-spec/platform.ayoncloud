import { z } from 'zod';
import { IdParams } from '../shared/shared.schemas';
import { AccountDocumentDto, DocumentUploadBody } from './account-document.schemas';

/**
 * Маршруты документов (change add-identity-documents). Сам файл сотруднику (GET /v1/admin/accounts/:id/documents/:documentId/file) —
 * не JSON, в карту не входит.
 */
export const accountDocumentRoutes = {
  /** Публичный: доступ — по токену подтверждения номера, токен не гасится. */
  'POST /v1/auth/register/documents': { body: DocumentUploadBody, response: AccountDocumentDto },
  'POST /v1/accounts/documents': { body: DocumentUploadBody, response: AccountDocumentDto },
  /** Модератор и администратор: список без содержимого. */
  'GET /v1/admin/accounts/:id/documents': { params: IdParams, response: z.array(AccountDocumentDto) },
} as const;
