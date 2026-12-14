import { twoFactorText } from '@ayon/dictionary';
import type { Locale } from '@ayon/types';
import type { MailTemplates, Urls } from '../dispatch/message.types';
import { link, renderLayout, type RenderedMail } from './layout.template';

// ---- Второй фактор (change add-2fa)

/** «Двухфакторная защита отключена администратором»: что случилось, что делать, кнопка в профиль. */
export function twoFactorResetMail(_d: MailTemplates['two-factor-reset'], locale: Locale, urls: Urls): RenderedMail {
  const subject = twoFactorText('resetMailSubject', locale);
  return renderLayout(subject, {
    locale, heading: subject, appUrl: urls.app,
    paragraphs: [twoFactorText('resetMailBody', locale)],
    button: { label: twoFactorText('resetMailButton', locale), url: link(urls.app, 'profile') },
  });
}
