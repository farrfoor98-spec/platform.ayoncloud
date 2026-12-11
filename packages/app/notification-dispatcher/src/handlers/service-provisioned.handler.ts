import type { Handler } from './handler.types';

/** Услуга стала «Работает»: письмо «Сервер … готов» владельцам — имя и IP, без логина и пароля. */
export const serviceProvisioned: Handler = async (ev, deps) => {
  const svc = await deps.service(ev.aggregateId);
  if (!svc) return [];
  return (await deps.owners(svc.accountId)).map((o) => ({
    channel: 'email', recipient: `user:${o.userId}`, to: o.email, locale: o.locale, template: 'service-ready',
    data: { serverName: svc.name, ipv4: svc.ipv4, serviceId: svc.serviceId },
  }));
};
