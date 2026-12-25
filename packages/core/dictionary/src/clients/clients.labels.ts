import type { Locale } from '@ayon/types';

// ---- Подписи действий журнала аудита во вкладке «Журнал» карточки клиента (change add-admin-clients).
// Неизвестное действие показывается своим кодом (clientAuditActionText).

export const clientAuditActionLabel: Record<string, Record<Locale, string>> = {
  'client.phone.revealed': { ru: 'Показ телефона', tg: 'Нишон додани телефон', en: 'Phone revealed' },
  'client.bank.revealed': { ru: 'Показ реквизитов', tg: 'Нишон додани реквизитҳо', en: 'Bank details revealed' },
  'account.restricted': { ru: 'Аккаунт ограничен', tg: 'Аккаунт маҳдуд шуд', en: 'Account restricted' },
  'account.unrestricted': { ru: 'Ограничение снято', tg: 'Маҳдудият бардошта шуд', en: 'Restriction lifted' },
  'account.created': { ru: 'Аккаунт создан', tg: 'Аккаунт сохта шуд', en: 'Account created' },
  'account.details.updated': { ru: 'Изменены реквизиты компании', tg: 'Реквизитҳои ширкат иваз шуданд', en: 'Company details changed' },
  'account.profile.updated': { ru: 'Изменены данные аккаунта', tg: 'Маълумоти аккаунт иваз шуд', en: 'Account details changed' },
  'account.identity.revealed': { ru: 'Показ паспорта', tg: 'Нишон додани шиноснома', en: 'Passport revealed' },
  'account.document.revealed': { ru: 'Показ документа', tg: 'Нишон додани ҳуҷҷат', en: 'Document revealed' },
  'account.review.approved': { ru: 'Данные проверены', tg: 'Маълумот санҷида шуд', en: 'Details approved' },
  'account.review.returned': { ru: 'Данные возвращены на исправление', tg: 'Маълумот барои ислоҳ баргардонида шуд', en: 'Details returned for correction' },
  'account.review.resubmitted': { ru: 'Данные отправлены на проверку', tg: 'Маълумот ба санҷиш фиристода шуд', en: 'Details resubmitted' },
  'auth.login.succeeded': { ru: 'Вход', tg: 'Даромад', en: 'Sign-in' },
  'auth.login.failed': { ru: 'Неудачный вход', tg: 'Даромади ноком', en: 'Failed sign-in' },
  'user.blocked': { ru: 'Вход заблокирован', tg: 'Даромад баста шуд', en: 'Sign-in blocked' },
  'user.unblocked': { ru: 'Вход разблокирован', tg: 'Даромад кушода шуд', en: 'Sign-in unblocked' },
  'user.totp.reset': { ru: 'Сброс второго фактора', tg: 'Аз нав танзими омили дуюм', en: 'Second factor reset' },
  'user.password.reset': { ru: 'Сброс пароля', tg: 'Аз нав танзими парол', en: 'Password reset' },
  'user.profile.updated': { ru: 'Изменены личные данные', tg: 'Маълумоти шахсӣ иваз шуд', en: 'Personal details changed' },
  'user.email_change.requested': { ru: 'Запрошена смена почты', tg: 'Ивази почта дархост шуд', en: 'Email change requested' },
  'user.email_change.confirmed': { ru: 'Почта изменена', tg: 'Почта иваз шуд', en: 'Email changed' },
  'ssh_key.added': { ru: 'Добавлен SSH-ключ', tg: 'Калиди SSH илова шуд', en: 'SSH key added' },
  'ssh_key.removed': { ru: 'Удалён SSH-ключ', tg: 'Калиди SSH нест карда шуд', en: 'SSH key removed' },
  'service.provisioned': { ru: 'Услуга выдана', tg: 'Хизмат дода шуд', en: 'Service provisioned' },
  'service.credentials.revealed': { ru: 'Показ пароля сервера', tg: 'Нишон додани пароли сервер', en: 'Server password revealed' },
  'billing.payment.confirmed': { ru: 'Оплата подтверждена', tg: 'Пардохт тасдиқ шуд', en: 'Payment confirmed' },
  'billing.ledger.adjusted': { ru: 'Корректировка баланса', tg: 'Ислоҳи баланс', en: 'Balance adjusted' },
  'domain.registrant.viewed': { ru: 'Показ данных владельца домена', tg: 'Нишон додани маълумоти соҳиби домен', en: 'Domain registrant viewed' },
  'domain.auto_renew.set': { ru: 'Изменено автопродление домена', tg: 'Тамдиди худкори домен иваз шуд', en: 'Domain auto-renew changed' },
  'domain.nameservers.set': { ru: 'Изменены серверы имён', tg: 'Серверҳои ном иваз шуданд', en: 'Nameservers changed' },
  'domain.nameservers.done': { ru: 'Серверы имён применены', tg: 'Серверҳои ном татбиқ шуданд', en: 'Nameservers applied' },
  'domain.registration.taken': { ru: 'Регистрация домена взята в работу', tg: 'Бақайдгирии домен ба кор гирифта шуд', en: 'Domain registration taken' },
  'domain.expiry.set': { ru: 'Указан срок домена', tg: 'Мӯҳлати домен муқаррар шуд', en: 'Domain expiry set' },
  'dns.record.added': { ru: 'Добавлена DNS-запись', tg: 'Сабти DNS илова шуд', en: 'DNS record added' },
  'dns.record.updated': { ru: 'Изменена DNS-запись', tg: 'Сабти DNS иваз шуд', en: 'DNS record changed' },
  'dns.record.deleted': { ru: 'Удалена DNS-запись', tg: 'Сабти DNS нест карда шуд', en: 'DNS record deleted' },
  'domain.deleted': { ru: 'Домен удалён из реестра', tg: 'Домен аз реестр хориҷ шуд', en: 'Domain deleted from registry' },
};

/** Подпись действия журнала; неизвестное — его код. */
export function clientAuditActionText(action: string, locale: Locale): string {
  return clientAuditActionLabel[action]?.[locale] ?? action;
}
