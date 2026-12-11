import { formatTjDate, formatTjDeadline, mt } from '@ayon/dictionary';
import type { Locale } from '@ayon/types';
import type { MailTemplates, Urls } from '../dispatch/message.types';
import { link, renderLayout, type RenderedMail } from './layout.template';

// ---- Смена почты (change add-account-profile, spec account-profile → Email change request / confirmation)

/** Письмо на новый адрес: кнопка «Подтвердить почту» — APP_URL + путь + одноразовый токен в query. */
export function emailChangeConfirmMail(d: MailTemplates['email-change-confirm'], locale: Locale, urls: Urls): RenderedMail {
  const subject = mt('emailConfirmSubject', locale);
  const until = `${formatTjDate(d.expiresAt)} ${formatTjDeadline(d.expiresAt, d.expiresAt)}`;
  return renderLayout(subject, {
    locale, heading: subject, appUrl: urls.app,
    paragraphs: [mt('emailConfirmLead', locale, { email: d.newEmail, until }), mt('emailConfirmIgnore', locale)],
    button: { label: mt('confirmEmail', locale), url: `${link(urls.app, 'profile/email/confirm')}?token=${encodeURIComponent(d.token)}` },
  });
}

/** Уведомление на старый адрес о запросе: новый адрес скрыт до r***@домен. */
export function emailChangeRequestedMail(d: MailTemplates['email-change-requested'], locale: Locale, urls: Urls): RenderedMail {
  const subject = mt('emailRequestedSubject', locale);
  return renderLayout(subject, {
    locale, heading: subject, appUrl: urls.app,
    paragraphs: [mt('emailRequestedLead', locale, { email: d.maskedEmail }), mt('emailNotYou', locale)],
    button: { label: mt('openProfile', locale), url: link(urls.app, 'profile') },
  });
}

/** Уведомление на старый адрес о завершённой смене. */
export function emailChangedMail(d: MailTemplates['email-changed'], locale: Locale, urls: Urls): RenderedMail {
  const subject = mt('emailChangedSubject', locale);
  return renderLayout(subject, {
    locale, heading: subject, appUrl: urls.app,
    paragraphs: [mt('emailChangedLead', locale, { email: d.maskedEmail }), mt('emailChangedNotYou', locale)],
    button: { label: mt('openOrder', locale), url: link(urls.app, '') },
  });
}
