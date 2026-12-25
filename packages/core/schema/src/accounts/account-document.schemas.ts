import { z } from 'zod';
import { AccountDocumentKind, AccountDocumentSlot } from '@ayon/types';

// ---- Документы аккаунта (change add-identity-documents, spec identity-documents)

/** id загруженных файлов в форме регистрации, компании и данных аккаунта; каких не хватает — проверяет API (document_required). */
export const AccountDocumentsInput = z.object({
  passportFront: z.string().uuid({ message: 'document_invalid' }).optional(),
  passportBack: z.string().uuid({ message: 'document_invalid' }).optional(),
  companyCertificate: z.string().uuid({ message: 'document_invalid' }).optional(),
});
export type AccountDocumentsInput = z.infer<typeof AccountDocumentsInput>;

export const AccountDocumentDto = z.object({
  id: z.string().uuid(), slot: AccountDocumentSlot, kind: AccountDocumentKind, fileName: z.string(), sizeBytes: z.number().int(),
});

/** Загрузка: multipart с полями file и slot (до регистрации — ещё phone и registrationToken). В браузере тело — FormData. */
export const DocumentUploadBody = z.custom<FormData>((v) => typeof FormData !== 'undefined' && v instanceof FormData);
/** Текстовые поля multipart: их разбирает API после файла. */
export const DocumentUploadFields = z.object({ slot: AccountDocumentSlot });
export const RegistrationDocumentUploadFields = DocumentUploadFields.extend({ phone: z.string().max(40), registrationToken: z.string().max(200) });
export const AccountDocumentParams = z.object({ id: z.string().uuid(), documentId: z.string().uuid() });
