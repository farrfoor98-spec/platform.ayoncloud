import type { Locale } from '@ayon/types';

/** Экраны «Профиль и компания», переключатель аккаунта, смена почты, SSH-ключи (change add-account-profile). Подключается в authText. */
export const accountsTexts = {
  // Личные данные
  mailLanguage: { ru: 'Язык писем', tg: 'Забони мактубҳо', en: 'Email language' },
  localeRu: { ru: 'Русский', tg: 'Русӣ', en: 'Russian' },
  localeTg: { ru: 'Тоҷикӣ', tg: 'Тоҷикӣ', en: 'Tajik' },
  localeEn: { ru: 'English', tg: 'Англисӣ', en: 'English' },
  phoneReadOnly: { ru: 'Номер телефона пока сменить нельзя', tg: 'Рақами телефонро ҳоло иваз кардан мумкин нест', en: 'The phone number cannot be changed yet' },
  pendingEmail: {
    ru: 'Ждём подтверждения {email} — ссылка действует до {until}',
    tg: 'Тасдиқи {email}-ро интизорем — пайванд то {until} амал мекунад',
    en: 'Waiting for {email} to be confirmed — the link works until {until}',
  },
  changeEmail: { ru: 'Сменить почту', tg: 'Иваз кардани почта', en: 'Change email' },
  saveChanges: { ru: 'Сохранить изменения', tg: 'Нигоҳ доштани тағйирот', en: 'Save changes' },
  changesSaved: { ru: 'Изменения сохранены', tg: 'Тағйирот нигоҳ дошта шуд', en: 'Changes saved' },

  // Смена почты
  newEmail: { ru: 'Новая почта', tg: 'Почтаи нав', en: 'New email' },
  emailChangeLead: {
    ru: 'Пришлём ссылку на новый адрес. Пока вы её не откроете, действует прежний.',
    tg: 'Пайвандро ба суроғаи нав мефиристем. То он кушода нашавад, суроғаи пешина амал мекунад.',
    en: 'We will send a link to the new address. Until you open it, the old one stays in use.',
  },
  sendLink: { ru: 'Отправить ссылку', tg: 'Фиристодани пайванд', en: 'Send link' },
  emailLinkSent: {
    ru: 'Мы отправили ссылку на {email}. Пока вы её не откроете, действует прежний адрес',
    tg: 'Мо пайвандро ба {email} фиристодем. То онро накушоед, суроғаи пешина амал мекунад',
    en: 'We sent a link to {email}. Until you open it, your old address stays in use',
  },
  emailConfirmTitle: { ru: 'Подтверждение почты', tg: 'Тасдиқи почта', en: 'Email confirmation' },
  emailConfirming: { ru: 'Подтверждаем адрес…', tg: 'Суроғаро тасдиқ мекунем…', en: 'Confirming the address…' },
  emailConfirmed: { ru: 'Почта изменена. Входите с новым адресом', tg: 'Почта иваз шуд. Бо суроғаи нав ворид шавед', en: 'Email changed. Sign in with the new address' },
  toCabinet: { ru: 'Перейти в кабинет', tg: 'Ба кабинет', en: 'Go to your account' },

  // Компания и реквизиты
  companySection: { ru: 'Компания', tg: 'Ширкат', en: 'Company' },
  bankSection: { ru: 'Банковские реквизиты', tg: 'Реквизитҳои бонкӣ', en: 'Bank details' },
  bankHint: {
    ru: 'Нужны для счетов и актов. Меняются без проверки',
    tg: 'Барои ҳисобҳо ва санадҳо лозиманд. Бе санҷиш иваз мешаванд',
    en: 'Used on invoices and statements. Changes need no review',
  },
  bankName: { ru: 'Банк', tg: 'Бонк', en: 'Bank' },
  bic: { ru: 'БИК', tg: 'РМБ', en: 'BIC' },
  bankAccount: { ru: 'Расчётный счёт', tg: 'Суратҳисоби ҳисоббаробаркунӣ', en: 'Account number' },
  corrAccount: { ru: 'Корреспондентский счёт', tg: 'Суратҳисоби корреспондентӣ', en: 'Correspondent account' },
  optional: { ru: 'Необязательно', tg: 'Ҳатмӣ нест', en: 'Optional' },
  notSet: { ru: 'Не указаны', tg: 'Нишон дода нашудаанд', en: 'Not set' },
  reviewLocked: { ru: 'Данные сейчас на проверке, изменить их нельзя', tg: 'Маълумот ҳоло дар санҷиш аст, тағйир додан мумкин нест', en: 'Your details are under review and cannot be changed now' },
  resubmitTitle: { ru: 'Данные уйдут на проверку', tg: 'Маълумот ба санҷиш меравад', en: 'Your details will go to review' },
  resubmitLead: {
    ru: 'Заказ новых услуг будет недоступен до проверки. Работающие серверы продолжат работать.',
    tg: 'То санҷиш фармоиши хизматҳои нав дастрас нест. Серверҳои фаъол кор мекунанд.',
    en: 'You cannot order new services until the review is done. Running servers keep working.',
  },
  closeDialog: { ru: 'Закрыть', tg: 'Пӯшидан', en: 'Close' },
  send: { ru: 'Отправить', tg: 'Фиристодан', en: 'Send' },

  // Аккаунты
  accountsMenu: { ru: 'Аккаунты', tg: 'Аккаунтҳо', en: 'Accounts' },
  personAccount: { ru: 'Частное лицо', tg: 'Шахси воқеӣ', en: 'Individual' },
  companyAccount: { ru: 'Компания', tg: 'Ширкат', en: 'Company' },
  addCompany: { ru: 'Добавить компанию', tg: 'Илова кардани ширкат', en: 'Add company' },
  addCompanyLead: {
    ru: 'Новая компания уйдёт на проверку. Пока она на проверке, заказывать услуги для неё нельзя.',
    tg: 'Ширкати нав ба санҷиш меравад. То анҷоми санҷиш барои он хизмат фармоиш додан мумкин нест.',
    en: 'The new company goes to review. Until it is approved, you cannot order services for it.',
  },

  // SSH-ключи
  sshKeys: { ru: 'SSH-ключи', tg: 'Калидҳои SSH', en: 'SSH keys' },
  sshKeysCount: { ru: 'Ключей: {n}', tg: 'Калидҳо: {n}', en: 'Keys: {n}' },
  manage: { ru: 'Управлять', tg: 'Идора кардан', en: 'Manage' },
  sshKeysLead: {
    ru: 'Ключи можно выбрать при заказе сервера. На уже созданные серверы они не добавляются.',
    tg: 'Калидҳоро ҳангоми фармоиши сервер интихоб кардан мумкин аст. Ба серверҳои мавҷуда илова намешаванд.',
    en: 'You can pick these keys when ordering a server. They are not added to existing servers.',
  },
  sshEmpty: { ru: 'Ключей пока нет', tg: 'Ҳоло калид нест', en: 'No keys yet' },
  keyName: { ru: 'Название', tg: 'Ном', en: 'Name' },
  keyNameHint: { ru: 'Например, «Ноутбук»', tg: 'Масалан, «Ноутбук»', en: 'For example, “Laptop”' },
  publicKey: { ru: 'Открытый ключ', tg: 'Калиди кушода', en: 'Public key' },
  publicKeyHint: {
    ru: 'Содержимое файла .pub: начинается с ssh-ed25519, ssh-rsa или ecdsa-sha2-',
    tg: 'Мундариҷаи файли .pub: бо ssh-ed25519, ssh-rsa ё ecdsa-sha2- оғоз мешавад',
    en: 'The contents of your .pub file: starts with ssh-ed25519, ssh-rsa or ecdsa-sha2-',
  },
  addKey: { ru: 'Добавить ключ', tg: 'Илова кардани калид', en: 'Add key' },
  fingerprint: { ru: 'Отпечаток', tg: 'Изи ангушт', en: 'Fingerprint' },
  keyAdded: { ru: 'Добавлен', tg: 'Илова шуд', en: 'Added' },
  deleteKeyConfirm: {
    ru: 'Удалить ключ «{name}»? С уже созданных серверов он не удалится',
    tg: 'Калиди «{name}»-ро нест кунем? Аз серверҳои мавҷуда нест карда намешавад',
    en: 'Delete key “{name}”? It will not be removed from existing servers',
  },
} satisfies Record<string, Record<Locale, string>>;
