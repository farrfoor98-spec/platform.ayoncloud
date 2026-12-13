import type { Handler } from './handler.types';

/**
 * «Имя занято»: «Не удалось зарегистрировать {домен}» с суммой, вернувшейся на баланс (spec domains → One of two names taken).
 * Имя и сумма — из события (домен к этому моменту уже переименован), аккаунт — по услуге.
 */
export const domainRegistrationFailed: Handler = async (ev, deps) => {
  const p = (ev.payload ?? {}) as { fqdn?: unknown; amount?: unknown };
  const svc = await deps.service(ev.aggregateId);
  if (!svc || typeof p.fqdn !== 'string') return [];
  const data = { domain: p.fqdn, amountDirams: typeof p.amount === 'number' ? p.amount : 0 };
  return (await deps.owners(svc.accountId)).map((o) => ({ channel: 'email', recipient: `user:${o.userId}`, to: o.email, locale: o.locale, template: 'domain-registration-failed', data }));
};
