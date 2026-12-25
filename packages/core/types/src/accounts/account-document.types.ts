import { z } from 'zod';
import type { AccountKind } from '../auth';

/** Документы аккаунта (change add-identity-documents, spec identity-documents). */
export const AccountDocumentSlot = z.enum(['passport_front', 'passport_back', 'company_certificate']);
export type AccountDocumentSlot = z.infer<typeof AccountDocumentSlot>;

/** Форматы: определяются по содержимому файла, не по имени. */
export const AccountDocumentKind = z.enum(['jpg', 'png', 'pdf']);
export type AccountDocumentKind = z.infer<typeof AccountDocumentKind>;

export const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;
/** До регистрации: загрузок в час на один подтверждённый номер. */
export const DOCUMENT_UPLOADS_PER_HOUR = 20;

/** Поле формы (documents.<поле>) для каждого документа. */
export const documentField = {
  passport_front: 'passportFront', passport_back: 'passportBack', company_certificate: 'companyCertificate',
} as const satisfies Record<AccountDocumentSlot, string>;

/** Обязательные документы по виду аккаунта. */
export const requiredDocuments = {
  person: ['passport_front', 'passport_back'], company: ['company_certificate'],
} as const satisfies Record<AccountKind, readonly AccountDocumentSlot[]>;
