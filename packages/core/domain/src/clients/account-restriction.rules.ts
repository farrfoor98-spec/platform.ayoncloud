import { AppError } from '@ayon/lib-errors';
import { RESTRICT_REASON_MAX, RESTRICT_REASON_MIN } from '@ayon/types';

/**
 * Ограничение аккаунта администратором (change add-admin-clients, spec admin-clients → Restricted account for the client):
 * вход остаётся, новые заказы серверов и доменов и показ пароля сервера — 403 account_blocked.
 * Оплата, продление доменов и обращения в поддержку эту проверку не вызывают.
 */
export function isAccountRestricted(account: { blockedAt: Date | null } | null): boolean {
  return !!account?.blockedAt;
}

export function assertAccountActive(account: { blockedAt: Date | null } | null): void {
  if (isAccountRestricted(account)) throw new AppError('account_blocked', 'account restricted', 403);
}

/** Причина ограничения: обрезанная строка 3–300 символов, иначе 400 restrict_reason_length с полем reason. */
export function restrictReason(input: string): string {
  const reason = input.trim();
  const n = [...reason].length;
  if (n < RESTRICT_REASON_MIN || n > RESTRICT_REASON_MAX) {
    throw new AppError('restrict_reason_length', 'restrict reason length', 400, { fields: { reason: 'restrict_reason_length' } });
  }
  return reason;
}
