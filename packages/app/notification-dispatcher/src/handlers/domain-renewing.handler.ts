import type { Handler } from './handler.types';

/** Автопродление списало деньги с баланса: «Домен {домен} продлевается» (spec domains → Auto-renewal). */
export const domainRenewing: Handler = async (ev, deps) => {
  const d = await deps.domain(ev.aggregateId);
  if (!d) return [];
  const amount = (ev.payload as { amount?: unknown } | null)?.amount;
  const data = { domain: d.fqdn, amountDirams: typeof amount === 'number' ? amount : d.renewPrice ?? 0, domainId: d.domainId };
  return (await deps.owners(d.accountId)).map((o) => ({ channel: 'email', recipient: `user:${o.userId}`, to: o.email, locale: o.locale, template: 'domain-renewing', data }));
};
