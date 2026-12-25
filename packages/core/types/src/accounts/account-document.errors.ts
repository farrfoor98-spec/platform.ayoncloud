import { z } from 'zod';

/** Коды ошибок документов (change add-identity-documents). Текст для человека — в @ayon/dictionary (accountDocumentErrorText). */
export const AccountDocumentErrorCode = z.enum([
  'document_required',
  'document_photo_type',
  'document_type',
  'document_too_large',
  'document_invalid',
  'document_rate_limited',
  'document_not_found',
  'review_documents_missing',
]);
export type AccountDocumentErrorCode = z.infer<typeof AccountDocumentErrorCode>;
