import type { AccountDocumentKind, AccountDocumentSlot, documentField } from '@ayon/types';

/** id загруженных файлов из формы (documents.passportFront …). */
export type AccountDocumentIds = Partial<Record<(typeof documentField)[AccountDocumentSlot], string>>;

/** Кто загрузил: до регистрации — подтверждённый номер (слепой индекс), в кабинете — пользователь. */
export type DocumentOwner = { userId: string } | { phoneHash: string };

export interface NewAccountDocument {
  owner: DocumentOwner; slot: AccountDocumentSlot; storageKey: string; fileName: string; kind: AccountDocumentKind; sizeBytes: number; now?: Date;
}
export interface AccountDocumentItem { id: string; slot: AccountDocumentSlot; kind: AccountDocumentKind; fileName: string; sizeBytes: number }
/** Файл для выдачи сотруднику. */
export interface AccountDocumentFile extends AccountDocumentItem { storageKey: string }
