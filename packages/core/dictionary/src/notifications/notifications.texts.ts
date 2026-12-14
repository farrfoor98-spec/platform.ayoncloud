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

  // change add-account-profile: смена почты
  emailConfirmSubject: { ru: 'Подтвердите новую почту', tg: 'Почтаи навро тасдиқ кунед', en: 'Confirm your new email' },
  emailConfirmLead: {
    ru: 'Чтобы входить в AYON cloud с адресом {email}, подтвердите его. Ссылка действует до {until} (время Душанбе) и только один раз.',
    tg: 'Барои ворид шудан ба AYON cloud бо суроғаи {email} онро тасдиқ кунед. Пайванд то {until} (вақти Душанбе) ва танҳо як маротиба амал мекунад.',
    en: 'To sign in to AYON cloud with {email}, please confirm it. The link works once, until {until} (Dushanbe time).',
  },
  emailConfirmIgnore: {
    ru: 'Если вы не запрашивали смену почты, просто удалите это письмо.',
    tg: 'Агар шумо иваз кардани почтаро дархост накарда бошед, ин мактубро нест кунед.',
    en: 'If you did not ask to change your email, just delete this message.',
  },
  confirmEmail: { ru: 'Подтвердить почту', tg: 'Тасдиқи почта', en: 'Confirm email' },
  emailRequestedSubject: { ru: 'Запрошена смена почты', tg: 'Иваз кардани почта дархост шуд', en: 'Email change requested' },
  emailRequestedLead: {
    ru: 'Для вашего аккаунта запрошена смена почты на {email}. Почта изменится, только если открыть ссылку из письма на новый адрес.',
    tg: 'Барои аккаунти шумо иваз кардани почта ба {email} дархост шуд. Почта танҳо пас аз кушодани пайванд аз мактуб ба суроғаи нав иваз мешавад.',
    en: 'Someone asked to change your account email to {email}. It changes only after the link in the email to the new address is opened.',
  },
  emailNotYou: {
    ru: 'Если это были не вы, смените пароль.',
    tg: 'Агар ин шумо набошед, паролро иваз кунед.',
    en: 'If this was not you, change your password.',
  },
  emailChangedSubject: { ru: 'Почта аккаунта изменена', tg: 'Почтаи аккаунт иваз шуд', en: 'Your account email was changed' },
  emailChangedLead: {
    ru: 'Почта вашего аккаунта изменена на {email}. Теперь входите с новым адресом, письма будут приходить туда.',
    tg: 'Почтаи аккаунти шумо ба {email} иваз шуд. Акнун бо суроғаи нав ворид шавед, мактубҳо ба он меоянд.',
    en: 'Your account email is now {email}. Sign in with the new address; emails will go there.',
  },
  emailChangedNotYou: {
    ru: 'Если это были не вы, срочно напишите в поддержку.',
    tg: 'Агар ин шумо набошед, фавран ба дастгирӣ нависед.',
    en: 'If this was not you, contact support right away.',
  },
  openProfile: { ru: 'Открыть профиль', tg: 'Кушодани профил', en: 'Open profile' },

  invoiceOverdueSubject: { ru: 'Срок оплаты счёта {invoice} прошёл', tg: 'Мӯҳлати пардохти ҳисоби {invoice} гузашт', en: 'Invoice {invoice} is overdue' },
  invoiceOverdueLead: {
    ru: 'Срок оплаты счёта {invoice} на {amount} прошёл {due}. Оплатите счёт, чтобы мы начали выдачу.',
    tg: 'Мӯҳлати пардохти ҳисоби {invoice} ба маблағи {amount} {due} гузашт. Ҳисобро пардохт кунед, то мо омодасозиро оғоз кунем.',
    en: 'Invoice {invoice} for {amount} was due on {due}. Please pay it so we can start setting up your service.',
  },
  payInvoice: { ru: 'Оплатить счёт', tg: 'Пардохти ҳисоб', en: 'Pay invoice' },

  // change add-domain-ordering
  domainExpiringSubject: { ru: '{domain} истекает {date}', tg: 'Мӯҳлати {domain} {date} ба охир мерасад', en: '{domain} expires on {date}' },
  domainExpiringLead: {
    ru: 'Срок регистрации домена {domain} заканчивается {date}. Продление на год стоит {price}.',
    tg: 'Мӯҳлати сабти домени {domain} {date} ба охир мерасад. Тамдид ба як сол {price} арзиш дорад.',
    en: 'The registration of {domain} ends on {date}. Renewing it for a year costs {price}.',
  },
  domainExpiringInvoice: {
    ru: 'Счёт на продление уже выставлен — оплатите его, чтобы домен не истёк.',
    tg: 'Ҳисоби тамдид аллакай пешниҳод шудааст — онро пардохт кунед, то домен ба охир нарасад.',
    en: 'A renewal invoice is waiting — pay it so the domain does not expire.',
  },
  renewDomain: { ru: 'Продлить', tg: 'Тамдид кардан', en: 'Renew' },
  domainRenewingSubject: { ru: 'Домен {domain} продлевается', tg: 'Домени {domain} тамдид мешавад', en: 'Domain {domain} is being renewed' },
  domainRenewingLead: {
    ru: 'Мы списали {amount} с баланса и продлеваем домен {domain} на год. Новая дата окончания появится в кабинете после продления.',
    tg: 'Мо {amount}-ро аз баланс гирифтем ва домени {domain}-ро ба як сол тамдид мекунем. Санаи нави анҷом пас аз тамдид дар кабинет пайдо мешавад.',
    en: 'We have charged {amount} to your balance and are renewing {domain} for a year. The new expiry date will appear in your account once it is done.',
  },
  openDomain: { ru: 'Открыть домен', tg: 'Кушодани домен', en: 'Open domain' },
  domainFailedSubject: { ru: 'Не удалось зарегистрировать {domain}', tg: 'Сабти {domain} муяссар нашуд', en: 'Could not register {domain}' },
  domainFailedLead: {
    ru: 'Имя {domain} уже занято в реестре. Мы вернули {amount} на баланс — выберите другое имя.',
    tg: 'Номи {domain} дар феҳрист аллакай банд аст. Мо {amount}-ро ба баланс баргардондем — номи дигар интихоб кунед.',
    en: 'The name {domain} is already taken in the registry. We have returned {amount} to your balance — please choose another name.',
  },
  chooseAnotherDomain: { ru: 'Выбрать другое имя', tg: 'Интихоби номи дигар', en: 'Choose another name' },
  // change add-support-tickets: только номер, тема и ссылка — без текста сообщений (spec support → Staff learn about tickets)
  ticketRepliedSubject: { ru: 'Ответ по обращению №{n}', tg: 'Ҷавоб ба муроҷиати №{n}', en: 'Reply to ticket #{n}' },
  ticketRepliedLead: {
    ru: 'Сотрудник поддержки ответил по обращению «{subject}». Ответ — в кабинете.',
    tg: 'Корманди дастгирӣ ба муроҷиати «{subject}» ҷавоб дод. Ҷавоб — дар кабинет.',
    en: 'Support has replied to your ticket “{subject}”. The reply is in your account.',
  },
  ticketClosedSubject: { ru: 'Обращение №{n} закрыто', tg: 'Муроҷиати №{n} баста шуд', en: 'Ticket #{n} closed' },
  ticketClosedLead: {
    ru: 'Обращение «{subject}» закрыто: неделю не было ответа. Если вопрос остался, ответьте в течение 14 дней — обращение откроется снова.',
    tg: 'Муроҷиати «{subject}» баста шуд: як ҳафта ҷавоб набуд. Агар савол боқӣ монда бошад, дар давоми 14 рӯз ҷавоб диҳед — муроҷиат боз кушода мешавад.',
    en: 'Ticket “{subject}” was closed after a week without a reply. If the issue remains, reply within 14 days and it will reopen.',
  },
  openTicket: { ru: 'Открыть обращение', tg: 'Кушодани муроҷиат', en: 'Open ticket' },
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
  // change add-domain-ordering: задача по домену — тип и имя вместо тарифа и региона
  domainTaskWaiting: 'Новая задача по домену: {task} {domain}, срок до {due}\n{url}',
  domainTaskOverdue: 'Просрочена задача по домену: {task} {domain}, срок был {due}\n{url}',
  // change add-support-tickets: номер, тема, аккаунт и ссылка — без текста сообщений
  ticketCreated: 'Новое обращение №{n}: {subject} — {account}\n{url}',
  ticketClientReplied: 'Ответ клиента в обращении №{n}: {subject} — {account}\n{url}',
  ticketOverdue: 'Обращение №{n} ждёт ответа {wait}: {subject} — {account}\n{url}',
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
