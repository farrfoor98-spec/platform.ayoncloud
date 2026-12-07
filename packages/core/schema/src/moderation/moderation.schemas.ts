import { z } from 'zod';
import { AccountKind, AccountReviewStatus } from '@ayon/types';
import { PersonData, CompanyData } from '../auth/auth.schemas';

// ---- Модерация аккаунтов (spec account-moderation)

/** Исправление данных после возврата: как шаг 2 регистрации, без телефона, пароля и вида аккаунта. */
export const AccountProfileBody = z.object({
  fullName: z.string().max(200), email: z.string().max(200),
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
