import { formatMoney, formatTjDate, mt } from '@ayon/dictionary';
import type { Locale } from '@ayon/types';
import type { MailTemplates, Urls } from '../dispatch/message.types';
import { link, renderLayout, type RenderedMail } from './layout.template';

/** Письмо-напоминание «Срок оплаты счёта … прошёл» с кнопкой «Оплатить счёт». */
export function invoiceOverdueMail(d: MailTemplates['invoice-overdue'], locale: Locale, urls: Urls): RenderedMail {
  const vars = { invoice: d.invoice, amount: formatMoney(d.amountDirams, locale), due: formatTjDate(d.dueAt) };
  const subject = mt('invoiceOverdueSubject', locale, vars);
  return renderLayout(subject, {
    locale, heading: subject, paragraphs: [mt('invoiceOverdueLead', locale, vars)], appUrl: urls.app,
    button: { label: mt('payInvoice', locale), url: link(urls.app, `invoices/${d.invoiceId}`) },
  });
}
