import { formatMoney, formatTjDate, mt } from '@ayon/dictionary';
import type { Locale } from '@ayon/types';
import type { MailTemplates, Urls } from '../dispatch/message.types';
import { link, renderLayout, type RenderedMail } from './layout.template';

/** Письмо «Счёт INV-… на … сомони» со сроком оплаты и кнопкой «Открыть счёт». */
export function invoiceCreatedMail(d: MailTemplates['invoice-created'], locale: Locale, urls: Urls): RenderedMail {
  const vars = { invoice: d.invoice, amount: formatMoney(d.amountDirams, locale) };
  const subject = mt('invoiceCreatedSubject', locale, vars);
  const paragraphs = [mt('invoiceCreatedLead', locale, vars)];
  if (d.orderNumber !== null) paragraphs.push(mt('invoiceCreatedOrder', locale, { order: String(d.orderNumber) }));
  if (d.dueAt) paragraphs.push(mt('invoiceCreatedDue', locale, { due: formatTjDate(d.dueAt) }));
  return renderLayout(subject, {
    locale, heading: subject, paragraphs, appUrl: urls.app,
    button: { label: mt('openInvoice', locale), url: link(urls.app, `invoices/${d.invoiceId}`) },
  });
}
