import { mt } from '@ayon/dictionary';
import type { Locale } from '@ayon/types';
import type { MailTemplates, Urls } from '../dispatch/message.types';
import { renderLayout, type RenderedMail } from './layout.template';

/** Письмо «Оплата получена — заказ №… передан в выдачу». */
export function orderPaidMail(d: MailTemplates['order-paid'], locale: Locale, urls: Urls): RenderedMail {
  const vars = { invoice: d.invoice, order: String(d.orderNumber) };
  const subject = mt('orderPaidSubject', locale, vars);
  return renderLayout(subject, {
    locale, heading: subject, paragraphs: [mt('orderPaidLead', locale, vars)], appUrl: urls.app,
    button: { label: mt('openOrder', locale), url: urls.app.replace(/\/+$/, '') + '/' },
  });
}
