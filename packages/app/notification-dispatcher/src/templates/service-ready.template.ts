import { mt } from '@ayon/dictionary';
import type { Locale } from '@ayon/types';
import type { MailTemplates, Urls } from '../dispatch/message.types';
import { fitSubject, link, renderLayout, type RenderedMail } from './layout.template';

/**
 * Письмо «Сервер … готов»: имя, IP и кнопка «Открыть доступы». Логина и пароля в письме нет (spec → No secrets in messages).
 * Имя сервера — обычный текст: ссылка собирается только из APP_URL и id услуги.
 */
export function serviceReadyMail(d: MailTemplates['service-ready'], locale: Locale, urls: Urls): RenderedMail {
  const subject = fitSubject((name) => mt('serviceReadySubject', locale, { name }), d.serverName);
  const paragraphs = [mt('serviceReadyLead', locale, { name: d.serverName })];
  if (d.ipv4) paragraphs.push(mt('serviceReadyIp', locale, { ip: d.ipv4 }));
  paragraphs.push(mt('serviceReadyAccess', locale));
  return renderLayout(subject, {
    locale, heading: mt('serviceReadySubject', locale, { name: d.serverName }), paragraphs, appUrl: urls.app,
    button: { label: mt('openAccess', locale), url: link(urls.app, `servers/${d.serviceId}`) },
  });
}
