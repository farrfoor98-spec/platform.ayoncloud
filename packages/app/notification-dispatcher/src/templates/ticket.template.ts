import { mt } from '@ayon/dictionary';
import type { Locale } from '@ayon/types';
import type { MailTemplates, Urls } from '../dispatch/message.types';
import { link, renderLayout, type RenderedMail } from './layout.template';

/**
 * Письма по обращениям (change add-support-tickets, spec support → Staff learn about tickets): номер, тема и кнопка
 * «Открыть обращение». Текст ответа не передаётся — клиент читает его в кабинете.
 */

export function ticketRepliedMail(d: MailTemplates['ticket-replied'], locale: Locale, urls: Urls): RenderedMail {
  const n = String(d.number);
  return renderLayout(mt('ticketRepliedSubject', locale, { n }), {
    locale, heading: mt('ticketRepliedSubject', locale, { n }), appUrl: urls.app,
    paragraphs: [mt('ticketRepliedLead', locale, { subject: d.subject })],
    button: { label: mt('openTicket', locale), url: link(urls.app, `support/${d.number}`) },
  });
}

export function ticketAutoClosedMail(d: MailTemplates['ticket-auto-closed'], locale: Locale, urls: Urls): RenderedMail {
  const n = String(d.number);
  return renderLayout(mt('ticketClosedSubject', locale, { n }), {
    locale, heading: mt('ticketClosedSubject', locale, { n }), appUrl: urls.app,
    paragraphs: [mt('ticketClosedLead', locale, { subject: d.subject })],
    button: { label: mt('openTicket', locale), url: link(urls.app, `support/${d.number}`) },
  });
}
