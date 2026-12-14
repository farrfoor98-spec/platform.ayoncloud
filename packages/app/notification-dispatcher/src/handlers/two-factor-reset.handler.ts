import type { Handler } from './handler.types';

/**
 * Сброс второго фактора администратором (change add-2fa, spec two-factor → Administrator reset requires a reason):
 * письмо самому пользователю. Причина сброса в письмо не попадает — она для журнала.
 */
export const twoFactorReset: Handler = async (ev, deps) => {
  const u = await deps.user(ev.aggregateId);
  if (!u) return [];
  return [{ channel: 'email', recipient: `user:${u.userId}`, to: u.email, locale: u.locale, template: 'two-factor-reset', data: {} }];
};
