import type { Handler } from './handler.types';

/** r***@pamir-trade.tj — новый адрес в письмах на старый (design add-account-profile, решение 2). */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at < 1) return '***';
  return `${email.slice(0, 1)}***${email.slice(at)}`;
}

/**
 * Запрос смены почты: письмо со ссылкой на новый адрес и уведомление на старый.
 * Оба письма — одному пользователю, поэтому у письма на новый адрес свой получатель `user:<id>:new-email` (журнал — одно сообщение на получателя).
 */
export const emailChangeRequested: Handler = async (ev, deps) => {
  const c = await deps.emailChange(ev.aggregateId);
  if (!c) return [];
  return [
    { channel: 'email', recipient: `user:${c.userId}:new-email`, to: c.newEmail, locale: c.locale, template: 'email-change-confirm', data: { newEmail: c.newEmail, token: c.token, expiresAt: c.expiresAt } },
    { channel: 'email', recipient: `user:${c.userId}`, to: c.oldEmail, locale: c.locale, template: 'email-change-requested', data: { maskedEmail: maskEmail(c.newEmail) } },
  ];
};

/** Смена подтверждена: «Почта аккаунта изменена» — на старый адрес. */
export const emailChanged: Handler = async (ev, deps) => {
  const c = await deps.emailChange(ev.aggregateId);
  if (!c) return [];
  return [{ channel: 'email', recipient: `user:${c.userId}`, to: c.oldEmail, locale: c.locale, template: 'email-changed', data: { maskedEmail: maskEmail(c.newEmail) } }];
};
