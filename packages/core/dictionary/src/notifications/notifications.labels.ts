import type { OutboxEventKind } from '@ayon/types';
import type { Dict } from '../shared';

/** Виды событий outbox — для экрана «Уведомления» в админке и сообщений о dead letter. */
export const outboxEventKindLabel: Dict<OutboxEventKind> = {
  'order-paid': { ru: 'Оплата получена', tg: 'Пардохт қабул шуд', en: 'Payment received' },
  'provisioning-task-created': { ru: 'Задача выдачи создана', tg: 'Вазифаи пешниҳод сохта шуд', en: 'Provisioning task created' },
  'service-provisioned': { ru: 'Сервер готов', tg: 'Сервер омода аст', en: 'Server ready' },
  'service-provisioning-failed': { ru: 'Выдача не удалась', tg: 'Пешниҳод анҷом наёфт', en: 'Provisioning failed' },
  'invoice-created': { ru: 'Новый счёт', tg: 'Ҳисоби нав', en: 'New invoice' },
  'invoice-overdue': { ru: 'Счёт просрочен', tg: 'Мӯҳлати ҳисоб гузашт', en: 'Invoice overdue' },
  'region-status-changed': { ru: 'Статус региона изменён', tg: 'Ҳолати минтақа тағйир ёфт', en: 'Region status changed' },
  'sms-otp-requested': { ru: 'SMS-код', tg: 'Рамзи SMS', en: 'SMS code' },
  'account-review-returned': { ru: 'Данные возвращены на исправление', tg: 'Маълумот барои ислоҳ баргардонида шуд', en: 'Details returned for correction' },
  'provisioning-task-waiting': { ru: 'Новая выдача', tg: 'Пешниҳоди нав', en: 'New provisioning task' },
  'provisioning-task-overdue': { ru: 'Просрочена выдача', tg: 'Мӯҳлати пешниҳод гузашт', en: 'Provisioning overdue' },
  'outbox-event-dead': { ru: 'Событие не обработано', tg: 'Ҳодиса коркард нашуд', en: 'Event not processed' },
  'email-change-requested': { ru: 'Запрошена смена почты', tg: 'Иваз кардани почта дархост шуд', en: 'Email change requested' },
  'email-changed': { ru: 'Почта изменена', tg: 'Почта иваз шуд', en: 'Email changed' },
  'dns-changed': { ru: 'Изменены DNS-записи', tg: 'Сабтҳои DNS тағйир ёфтанд', en: 'DNS records changed' },
  'domain-expiring': { ru: 'Домен скоро истекает', tg: 'Мӯҳлати домен ба зудӣ мегузарад', en: 'Domain expiring soon' },
  'domain-renewing': { ru: 'Домен продлевается', tg: 'Домен тамдид мешавад', en: 'Domain renewing' },
  'domain-registration-failed': { ru: 'Домен не зарегистрирован', tg: 'Домен сабт нашуд', en: 'Domain not registered' },
  'ticket-created': { ru: 'Новое обращение', tg: 'Муроҷиати нав', en: 'New ticket' },
  'ticket-replied': { ru: 'Ответ в обращении', tg: 'Ҷавоб дар муроҷиат', en: 'Ticket reply' },
  'ticket-overdue': { ru: 'Обращение ждёт ответа', tg: 'Муроҷиат интизори ҷавоб аст', en: 'Ticket awaiting reply' },
  'ticket-auto-closed': { ru: 'Обращение закрыто', tg: 'Муроҷиат баста шуд', en: 'Ticket closed' },
  'two-factor-reset': { ru: 'Сброс двухфакторной защиты', tg: 'Бекор кардани ҳимояи дуомилӣ', en: 'Two-factor reset' },
};
