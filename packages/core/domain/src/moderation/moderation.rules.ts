/**
 * Проверка данных аккаунта модератором (change add-auth, spec account-moderation). Чистые правила без базы.
 * pending → approved | returned (с комментарием), returned → pending (клиент исправил и отправил снова).
 */
import type { AccountReviewStatus, StaffRole } from '@ayon/types';
import { AppError } from '@ayon/lib-errors';

export type ReviewAction = 'approve' | 'return' | 'resubmit';

export const REVIEW_COMMENT = { min: 10, max: 1000 } as const;

/** Кто видит очередь и принимает решения. */
export const MODERATOR_ROLES: readonly StaffRole[] = ['moderator', 'admin'];

/** Статус после действия; недопустимый переход — 409 (решение модератора — review_already_decided, клиента — profile_locked). */
export function nextReviewStatus(from: AccountReviewStatus, action: ReviewAction): AccountReviewStatus {
  if (action === 'resubmit') {
    if (from !== 'returned') throw new AppError('profile_locked', 'profile is not returned for correction', 409);
    return 'pending';
  }
  if (from !== 'pending') throw new AppError('review_already_decided', 'review already decided', 409);
  return action === 'approve' ? 'approved' : 'returned';
}

/** Комментарий при возврате: обрезанный, 10–1000 символов. */
export function normalizeReviewComment(comment: string | undefined | null): string {
  const c = (comment ?? '').trim();
  const n = [...c].length;
  if (n < REVIEW_COMMENT.min || n > REVIEW_COMMENT.max) {
    throw new AppError('review_comment_required', 'comment length', 400, { fields: { comment: 'review_comment_required' } });
  }
  return c;
}

/**
 * Данные аккаунта клиент меняет после возврата на исправление и в проверенном аккаунте (change add-account-profile);
 * пока данные на проверке — нельзя.
 */
export function canEditProfile(status: AccountReviewStatus): boolean {
  return status === 'returned' || status === 'approved';
}

/**
 * Статус после сохранения данных из регистрации (spec account-moderation → Approved account data change).
 * Проверенный аккаунт с изменениями уходит на проверку сразу; возвращённый ждёт «Отправить на проверку»;
 * без изменений статус не меняется. В статусе pending — 409 profile_locked.
 */
export function afterProfileEdit(status: AccountReviewStatus, changed: boolean): AccountReviewStatus {
  if (!canEditProfile(status)) throw new AppError('profile_locked', 'profile locked', 409);
  return status === 'approved' && changed ? 'pending' : status;
}

/** Заказ и оплата — только для проверенного аккаунта. */
export function canOrder(account: { reviewStatus: AccountReviewStatus }): boolean {
  return account.reviewStatus === 'approved';
}

export function assertCanOrder(account: { reviewStatus: AccountReviewStatus } | null): void {
  if (!account || !canOrder(account)) throw new AppError('account_not_approved', 'account not approved', 403);
}
