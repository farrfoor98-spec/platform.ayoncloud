import { z } from 'zod';
import { AccountKind, AccountReviewStatus } from '@ayon/types';
import { PersonData, CompanyData } from '../auth/auth.schemas';

// ---- Модерация аккаунтов (spec account-moderation)

/**
 * Данные из регистрации — после возврата или в проверенном аккаунте (тогда он уйдёт на проверку): как шаг 2 регистрации,
 * без телефона, пароля, вида аккаунта и email (email — POST /v1/profile/email с подтверждением, change add-account-profile).
 */
export const AccountProfileBody = z.object({
  fullName: z.string().max(200),
  person: PersonData.optional(), company: CompanyData.optional(),
});
export const AccountProfileDto = z.object({
  id: z.string().uuid(), kind: AccountKind, reviewStatus: AccountReviewStatus, reviewComment: z.string().nullable(),
  submittedAt: z.coerce.date(), reviewedAt: z.coerce.date().nullable(),
  fullName: z.string(), email: z.string(), phone: z.string().nullable(),
  company: CompanyData.nullable(), person: PersonData.nullable(),
});
export const ReviewQueueItemDto = z.object({
  id: z.string().uuid(), kind: AccountKind, name: z.string(), taxId: z.string().nullable(), submittedAt: z.coerce.date(),
  owner: z.object({ fullName: z.string(), email: z.string(), phone: z.string().nullable() }),
});
export const ReturnReviewBody = z.object({ comment: z.string().max(2000) });
