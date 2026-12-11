import type { Locale } from '@ayon/types';

/**
 * Тексты писем клиентам (change add-notifications) на ru / tg / en. Подстановки — {переменные}.
 * Тема письма — не длиннее 60 символов (spec notifications → Email format); длинное имя сервера обрезает шаблон.
 */
const mailTexts = {
  greeting: { ru: 'Здравствуйте!', tg: 'Ассалому алейкум!', en: 'Hello!' },
  footer: {
    ru: 'Это письмо отправлено автоматически, отвечать на него не нужно. Ваш кабинет: {appUrl}',
    tg: 'Ин мактуб ба таври худкор фиристода шуд, ба он ҷавоб додан лозим нест. Кабинети шумо: {appUrl}',
    en: 'This email was sent automatically, please do not reply. Your account: {appUrl}',
  },

  invoiceCreatedSubject: { ru: 'Счёт {invoice} на {amount}', tg: 'Ҳисоби {invoice} ба маблағи {amount}', en: 'Invoice {invoice} for {amount}' },
  invoiceCreatedLead: {
    ru: 'Мы выставили счёт {invoice} на {amount}.',
    tg: 'Мо ҳисоби {invoice}-ро ба маблағи {amount} пешниҳод кардем.',
    en: 'We have issued invoice {invoice} for {amount}.',
  },
  invoiceCreatedOrder: { ru: 'Счёт по заказу №{order}.', tg: 'Ҳисоб барои фармоиши №{order}.', en: 'The invoice is for order #{order}.' },
  invoiceCreatedDue: {
    ru: 'Оплатите его до {due}, чтобы мы начали выдачу.',
    tg: 'Онро то {due} пардохт кунед, то мо омодасозиро оғоз кунем.',
    en: 'Please pay it by {due} so we can start setting up your service.',
  },
  openInvoice: { ru: 'Открыть счёт', tg: 'Кушодани ҳисоб', en: 'Open invoice' },

  orderPaidSubject: {
    ru: 'Оплата получена — заказ №{order} передан в выдачу',
    tg: 'Пардохт қабул шуд — фармоиши №{order} дар омодасозӣ',
    en: 'Payment received — order #{order} is being set up',
  },
  orderPaidLead: {
    ru: 'Оплата по счёту {invoice} получена. Заказ №{order} передан в выдачу — мы пришлём письмо, когда сервер будет готов.',
    tg: 'Пардохт аз рӯи ҳисоби {invoice} қабул шуд. Фармоиши №{order} ба омодасозӣ супорида шуд — вақте сервер омода шавад, мо мактуб мефиристем.',
    en: 'We have received payment for invoice {invoice}. Order #{order} is being set up — we will email you when the server is ready.',
  },
  openOrder: { ru: 'Открыть кабинет', tg: 'Кушодани кабинет', en: 'Open your account' },

  serviceReadySubject: { ru: 'Сервер {name} готов', tg: 'Сервери {name} омода аст', en: 'Server {name} is ready' },
  serviceReadyLead: { ru: 'Сервер {name} создан и работает.', tg: 'Сервери {name} сохта шуд ва кор мекунад.', en: 'Server {name} has been created and is running.' },
  serviceReadyIp: { ru: 'IP-адрес: {ip}', tg: 'Суроғаи IP: {ip}', en: 'IP address: {ip}' },
  serviceReadyAccess: {
    ru: 'Логин и пароль — на странице сервера в кабинете, по кнопке «Показать пароль». В письмах мы пароли не присылаем.',
    tg: 'Логин ва парол — дар саҳифаи сервер дар кабинет, бо тугмаи «Нишон додани парол». Мо паролро бо мактуб намефиристем.',
    en: 'Your login and password are on the server page in your account, under “Show password”. We never send passwords by email.',
  },
  openAccess: { ru: 'Открыть доступы', tg: 'Кушодани дастрасӣ', en: 'Open access details' },

  invoiceOverdueSubject: { ru: 'Срок оплаты счёта {invoice} прошёл', tg: 'Мӯҳлати пардохти ҳисоби {invoice} гузашт', en: 'Invoice {invoice} is overdue' },
  invoiceOverdueLead: {
    ru: 'Срок оплаты счёта {invoice} на {amount} прошёл {due}. Оплатите счёт, чтобы мы начали выдачу.',
    tg: 'Мӯҳлати пардохти ҳисоби {invoice} ба маблағи {amount} {due} гузашт. Ҳисобро пардохт кунед, то мо омодасозиро оғоз кунем.',
    en: 'Invoice {invoice} for {amount} was due on {due}. Please pay it so we can start setting up your service.',
  },
  payInvoice: { ru: 'Оплатить счёт', tg: 'Пардохти ҳисоб', en: 'Pay invoice' },
} satisfies Record<string, Record<Locale, string>>;

export type MailTextKey = keyof typeof mailTexts;
export const mailText: Record<MailTextKey, Record<Locale, string>> = mailTexts;

/** Текст письма с подстановкой {переменных}. Значения подставляются как есть — экранирует шаблон. */
export function mt(key: MailTextKey, locale: Locale, vars: Record<string, string> = {}): string {
  return mailText[key][locale].replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '');
}

/** Сообщения сотрудникам в Telegram — на русском (spec notifications → Recipient language). */
const staffTexts = {
  invoiceCreated: 'Новый счёт {invoice}: {amount}, {account}\n{url}',
  taskWaiting: 'Новая выдача: {plan}, {region}, срок до {due}\n{url}',
  taskOverdue: 'Просрочена выдача: {plan}, {region}, срок был {due}\n{url}',
  eventDead: 'Не отправлено: {kind} ({label}) — {error}\n{url}',
  noRegion: 'регион не указан',
};
export type StaffTextKey = keyof typeof staffTexts;

export function st(key: StaffTextKey, vars: Record<string, string> = {}): string {
  return staffTexts[key].replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '');
}

/** Экран «Уведомления» в админке. Подключается в authText (auth/auth.texts.ts), как тексты других областей. */
export const notificationsTexts = {
  notificationsTitle: { ru: 'Уведомления', tg: 'Огоҳиномаҳо', en: 'Notifications' },
  notificationsLead: {
    ru: 'Письма и сообщения, которые не удалось отправить после всех повторов',
    tg: 'Мактубҳо ва паёмҳое, ки пас аз ҳамаи кӯшишҳо фиристода нашуданд',
    en: 'Emails and messages that could not be sent after all retries',
  },
  notificationsEmpty: { ru: 'Все уведомления отправлены', tg: 'Ҳамаи огоҳиномаҳо фиристода шуданд', en: 'All notifications have been sent' },
  notificationsLoadError: { ru: 'Не удалось загрузить список. Обновите страницу', tg: 'Рӯйхатро бор кардан нашуд. Саҳифаро нав кунед', en: 'Could not load the list. Refresh the page' },
  colEvent: { ru: 'Событие', tg: 'Ҳодиса', en: 'Event' },
  colWhen: { ru: 'Когда', tg: 'Кай', en: 'When' },
  colAttempts: { ru: 'Попыток', tg: 'Кӯшишҳо', en: 'Attempts' },
  colReason: { ru: 'Причина', tg: 'Сабаб', en: 'Reason' },
  retrySend: { ru: 'Отправить снова', tg: 'Аз нав фиристодан', en: 'Send again' },
  retryQueued: { ru: 'Отправим снова', tg: 'Аз нав мефиристем', en: 'We will send it again' },
} satisfies Record<string, Record<Locale, string>>;
