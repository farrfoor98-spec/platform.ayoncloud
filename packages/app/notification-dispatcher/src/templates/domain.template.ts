import { formatMoney, formatTjDate, mt } from '@ayon/dictionary';
import type { Locale } from '@ayon/types';
import type { MailTemplates, Urls } from '../dispatch/message.types';
import { fitSubject, link, renderLayout, type RenderedMail } from './layout.template';

/**
 * Письма о доменах (change add-domain-ordering, design решение 10). Имя домена — обычный текст;
 * ссылки собираются только из APP_URL и id (spec notifications → Links only to AYON).
 */

/** «{домен} истекает {дата}»: цена продления и кнопка «Продлить» — на открытый счёт или на домен. */
export function domainExpiringMail(d: MailTemplates['domain-expiring'], locale: Locale, urls: Urls): RenderedMail {
  const date = formatTjDate(d.expiresAt);
  const subject = fitSubject((domain) => mt('domainExpiringSubject', locale, { domain, date }), d.domain);
  const paragraphs = [mt('domainExpiringLead', locale, { domain: d.domain, date, price: d.renewPriceDirams === null ? '—' : formatMoney(d.renewPriceDirams, locale) })];
  if (d.invoiceId) paragraphs.push(mt('domainExpiringInvoice', locale));
  return renderLayout(subject, {
    locale, heading: mt('domainExpiringSubject', locale, { domain: d.domain, date }), paragraphs, appUrl: urls.app,
    button: { label: mt('renewDomain', locale), url: link(urls.app, d.invoiceId ? `invoices/${d.invoiceId}` : `domains/${d.domainId}`) },
  });
}

/** «Домен {домен} продлевается»: сколько списано с баланса. */
export function domainRenewingMail(d: MailTemplates['domain-renewing'], locale: Locale, urls: Urls): RenderedMail {
  const subject = fitSubject((domain) => mt('domainRenewingSubject', locale, { domain }), d.domain);
  return renderLayout(subject, {
    locale, heading: mt('domainRenewingSubject', locale, { domain: d.domain }), appUrl: urls.app,
    paragraphs: [mt('domainRenewingLead', locale, { domain: d.domain, amount: formatMoney(d.amountDirams, locale) })],
    button: { label: mt('openDomain', locale), url: link(urls.app, `domains/${d.domainId}`) },
  });
}

/** «Не удалось зарегистрировать {домен}»: сумма вернулась на баланс, кнопка — к поиску доменов. */
export function domainRegistrationFailedMail(d: MailTemplates['domain-registration-failed'], locale: Locale, urls: Urls): RenderedMail {
  const subject = fitSubject((domain) => mt('domainFailedSubject', locale, { domain }), d.domain);
  return renderLayout(subject, {
    locale, heading: mt('domainFailedSubject', locale, { domain: d.domain }), appUrl: urls.app,
    paragraphs: [mt('domainFailedLead', locale, { domain: d.domain, amount: formatMoney(d.amountDirams, locale) })],
    button: { label: mt('chooseAnotherDomain', locale), url: link(urls.app, 'domains') },
  });
}
