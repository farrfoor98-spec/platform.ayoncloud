import type { Locale } from '@ayon/types';

/** Тексты модерации аккаунтов: кабинет клиента, админка, SMS. Подключаются в authText (auth/auth.texts.ts). */
export const moderationTexts = {
  smsReviewReturned: { ru: 'AYON: проверьте данные в личном кабинете.', tg: 'AYON: маълумотро дар кабинети шахсӣ санҷед.', en: 'AYON: please check your details in your account.' },
  reviewPendingBanner: { ru: 'Данные на проверке. Заказ услуг станет доступен после проверки', tg: 'Маълумот дар санҷиш аст. Фармоиши хизматрасонӣ пас аз санҷиш дастрас мешавад', en: 'Your details are being checked. You can order services once they are verified' },
  reviewReturnedBanner: { ru: 'Нужно исправить данные', tg: 'Маълумотро ислоҳ кардан лозим аст', en: 'Please fix your details' },
  reviewReturnedLead: { ru: 'Комментарий модератора:', tg: 'Шарҳи модератор:', en: 'Moderator comment:' },
  fixData: { ru: 'Исправить данные', tg: 'Ислоҳ кардани маълумот', en: 'Fix details' },
  submitForReview: { ru: 'Отправить на проверку', tg: 'Барои санҷиш фиристодан', en: 'Submit for review' },
  submittedForReview: { ru: 'Данные отправлены на проверку', tg: 'Маълумот барои санҷиш фиристода шуд', en: 'Details submitted for review' },
  saved: { ru: 'Сохранено', tg: 'Нигоҳ дошта шуд', en: 'Saved' },
  accountData: { ru: 'Данные аккаунта', tg: 'Маълумоти аккаунт', en: 'Account details' },
  reviewsTitle: { ru: 'Проверка клиентов', tg: 'Санҷиши мизоҷон', en: 'Client review' },
  reviewsLead: { ru: 'Новые и исправленные данные клиентов — сначала самые давние', tg: 'Маълумоти нав ва ислоҳшудаи мизоҷон — аввал кӯҳнатаринҳо', en: 'New and corrected client details, oldest first' },
  reviewsEmpty: { ru: 'Новых клиентов на проверке нет', tg: 'Мизоҷони нав дар санҷиш нестанд', en: 'No clients waiting for review' },
  submittedAt: { ru: 'Отправлено', tg: 'Фиристода шуд', en: 'Submitted' },
  approve: { ru: 'Одобрить', tg: 'Тасдиқ кардан', en: 'Approve' },
  returnForFix: { ru: 'Вернуть на исправление', tg: 'Барои ислоҳ баргардондан', en: 'Return for correction' },
  reviewComment: { ru: 'Что исправить', tg: 'Чиро ислоҳ кардан лозим', en: 'What to fix' },
  open: { ru: 'Открыть', tg: 'Кушодан', en: 'Open' },
  owner: { ru: 'Владелец', tg: 'Соҳиб', en: 'Owner' },
  reviewStatus: { ru: 'Проверка', tg: 'Санҷиш', en: 'Review' },
} satisfies Record<string, Record<Locale, string>>;
