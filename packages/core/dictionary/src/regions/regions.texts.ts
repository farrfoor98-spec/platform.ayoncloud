import type { Locale } from '@ayon/types';

/** Тексты экрана «Регионы и дата-центры» (change add-regions). Подключаются в authText (auth/auth.texts.ts). */
export const regionsTexts = {
  regionsTitle: { ru: 'Регионы и дата-центры', tg: 'Минтақаҳо ва маркази додаҳо', en: 'Regions and data centers' },
  regionsLead: { ru: 'Статус меняется у клиентов в течение минуты, без релиза', tg: 'Ҳолат дар давоми як дақиқа барои мизоҷон иваз мешавад, бе релиз', en: 'Clients see the new status within a minute, no release needed' },
  regionsEmpty: { ru: 'Регионов пока нет', tg: 'Ҳоло минтақаҳо нестанд', en: 'No regions yet' },
  region: { ru: 'Регион', tg: 'Минтақа', en: 'Region' },
  regionStatus: { ru: 'Статус', tg: 'Ҳолат', en: 'Status' },
  launchNote: { ru: 'Заметка о запуске', tg: 'Қайд дар бораи оғоз', en: 'Launch note' },
  launchNotePlaceholder: { ru: 'Например, «Запуск весной 2027»', tg: 'Масалан, «Оғоз дар баҳори 2027»', en: 'For example, “Launching spring 2027”' },
  launchNoteHint: { ru: 'Клиенты видят её на карте у регионов «Строится» и «Планируется»', tg: 'Мизоҷон онро дар харита назди минтақаҳои «Сохта мешавад» ва «Ба нақша гирифта шудааст» мебинанд', en: 'Clients see it on the map for “Coming soon” and “Planned” regions' },
  regionCloseTitle: { ru: 'Закрыть заказы в «{name}»?', tg: 'Фармоишҳоро дар «{name}» бастан?', en: 'Stop orders in “{name}”?' },
  regionCloseText: { ru: 'Новые заказы в «{name}» станут недоступны. Работающие серверы не пострадают', tg: 'Фармоишҳои нав дар «{name}» дастнорас мешаванд. Серверҳои кории ҷорӣ осеб намебинанд', en: 'New orders in “{name}” will be unavailable. Running servers are not affected' },
  regionCloseConfirm: { ru: 'Сменить статус', tg: 'Иваз кардани ҳолат', en: 'Change status' },
  saveFailed: { ru: 'Не удалось сохранить. Попробуйте ещё раз', tg: 'Нигоҳ доштан нашуд. Бори дигар кӯшиш кунед', en: 'Could not save. Try again' },
  mapPreview: { ru: 'Так карту видят клиенты', tg: 'Мизоҷон харитаро чунин мебинанд', en: 'This is how clients see the map' },
} satisfies Record<string, Record<Locale, string>>;
