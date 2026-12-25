/**
 * Документы аккаунта (change add-identity-documents, spec identity-documents): что обязательно, какие форматы и размер.
 * Чистые правила без базы и хранилища.
 */
import { AppError } from '@ayon/lib-errors';
import { DOCUMENT_MAX_BYTES, documentField, requiredDocuments, type AccountDocumentKind, type AccountDocumentSlot, type AccountKind } from '@ayon/types';
import { attachmentKind } from '../support/attachment.rules';

/** Поля формы с кодом document_required для документов, которых не хватает; пустой объект — всё на месте. */
export function missingDocumentFields(kind: AccountKind, present: Iterable<AccountDocumentSlot>): Record<string, 'document_required'> {
  const have = new Set(present);
  const f: Record<string, 'document_required'> = {};
  for (const slot of requiredDocuments[kind]) if (!have.has(slot)) f[`documents.${documentField[slot]}`] = 'document_required';
  return f;
}

/** Документы формы: загруженные id по видам. */
export function givenDocuments(documents: Partial<Record<(typeof documentField)[AccountDocumentSlot], string>>): AccountDocumentSlot[] {
  return (Object.keys(documentField) as AccountDocumentSlot[]).filter((s) => documents[documentField[s]]);
}

/** Формат по первым байтам: фото паспорта — JPG или PNG, шаҳодатнома — ещё и PDF. Ошибки — 413 и 422. */
export function assertDocument(head: Uint8Array, size: number, slot: AccountDocumentSlot): AccountDocumentKind {
  if (size > DOCUMENT_MAX_BYTES) throw new AppError('document_too_large', 'document_too_large', 413);
  const kind = attachmentKind(head, '');
  if (kind === 'jpg' || kind === 'png') return kind;
  if (slot === 'company_certificate') {
    if (kind === 'pdf') return kind;
    throw new AppError('document_type', 'document_type', 422);
  }
  throw new AppError('document_photo_type', 'document_photo_type', 422);
}

export const documentMime: Record<AccountDocumentKind, string> = { jpg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf' };
