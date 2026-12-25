import type { AccountKind, AccountReviewStatus, Locale } from '@ayon/types';
import type { AccountDocumentItem, AccountDocumentIds } from './account-documents.types';
import type { BankDetails, CompanyDetails } from '@ayon/domain';

/** Аккаунт в переключателе: без реквизитов. */
export interface AccountListItem { id: string; kind: AccountKind; name: string; memberRole: string; reviewStatus: AccountReviewStatus }

/** Данные аккаунта для «Профиль и компания»; bank — расшифрован, только участнику. */
export interface AccountDetails {
  id: string; kind: AccountKind; name: string; reviewStatus: AccountReviewStatus;
  company: CompanyDetails | null;
  bank: BankDetails | null;
  documents: AccountDocumentItem[];
}

/** Изменение аккаунта: название, ИНН и адрес — данные модерации; банк — без проверки. */
export interface AccountUpdateInput { company?: Partial<CompanyDetails>; bank?: BankDetails | null; documents?: AccountDocumentIds }

/** Личные данные пользователя. */
export interface PersonalInput { fullName?: string; locale?: Locale; documents?: AccountDocumentIds }

export interface SshKeyItem { id: string; name: string; fingerprint: string; createdAt: Date }

/** Ожидающая подтверждения смена почты. */
export interface PendingEmailChange { newEmail: string; expiresAt: Date }

/** Данные для писем о смене почты (диспетчер уведомлений). token — только для письма на новый адрес. */
export interface EmailChangeMail { userId: string; oldEmail: string; newEmail: string; token: string; expiresAt: Date; locale: Locale }
