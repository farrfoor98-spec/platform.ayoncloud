import { z } from 'zod';
import { AccountKind, AccountReviewStatus, Locale } from '@ayon/types';
import { CompanyData } from '../auth/auth.schemas';
import { AccountDocumentDto, AccountDocumentsInput } from './account-document.schemas';

// ---- Профиль, аккаунты, SSH-ключи (change add-account-profile, spec account-profile)

export const PendingEmailChangeDto = z.object({ newEmail: z.string(), expiresAt: z.coerce.date() });

/** «Личные данные»: телефон только показывается; pendingEmail — ждём подтверждения нового адреса. */
export const ProfileDto = z.object({
  fullName: z.string(), email: z.string(), phone: z.string().nullable(), locale: Locale,
  pendingEmail: PendingEmailChangeDto.nullable(),
});
export const ProfilePatchBody = z.object({ fullName: z.string().max(400).optional(), locale: Locale.optional(), documents: AccountDocumentsInput.optional() });

export const EmailChangeBody = z.object({ newEmail: z.string().max(200), password: z.string().max(200) });
export const EmailConfirmBody = z.object({ token: z.string().max(200) });
export const EmailConfirmResponse = z.object({ email: z.string() });

/** Банковские реквизиты компании: хранятся зашифрованными, отдаются только участнику аккаунта. */
export const BankDetails = z.object({
  bankName: z.string().max(200), bic: z.string().max(200), account: z.string().max(200),
  corrAccount: z.string().max(200).nullable().optional(),
});

export const AccountListItemDto = z.object({ id: z.string().uuid(), kind: AccountKind, name: z.string(), memberRole: z.string(), reviewStatus: AccountReviewStatus });
export const AccountDetailsDto = z.object({
  id: z.string().uuid(), kind: AccountKind, name: z.string(), reviewStatus: AccountReviewStatus,
  company: CompanyData.nullable(), bank: BankDetails.nullable(),
  documents: z.array(AccountDocumentDto),
});
export const CreateCompanyBody = CompanyData.extend({ documents: AccountDocumentsInput.default({}) });
/** Название, ИНН и адрес — данные модерации (проверенный аккаунт уйдёт на проверку); bank: null — стереть реквизиты. */
export const AccountPatchBody = z.object({ company: CompanyData.partial().optional(), bank: BankDetails.nullable().optional(), documents: AccountDocumentsInput.optional() });
export const AccountPatchResponse = z.object({ reviewStatus: AccountReviewStatus });

export const SshKeyDto = z.object({ id: z.string().uuid(), name: z.string(), fingerprint: z.string(), createdAt: z.coerce.date() });
export const SshKeyBody = z.object({ name: z.string().max(400), publicKey: z.string().max(20000) });
