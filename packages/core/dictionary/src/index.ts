/**
 * Подписи для перечислений на трёх языках. Один источник для кабинета, админки, писем и Telegram.
 * Тип Record<Enum, …> не даст забыть перевод при добавлении нового статуса.
 */
import type { Locale, ServiceStatus, RegionStatus, OrderStatus } from '@ayon/types';

type Dict<K extends string> = Record<K, Record<Locale, string>>;

export const serviceStatusLabel: Dict<ServiceStatus> = {
  pending: { ru: 'Ожидает выдачи', tg: 'Интизори додан', en: 'Pending' },
  provisioning: { ru: 'Устанавливается', tg: 'Насб мешавад', en: 'Provisioning' },
  active: { ru: 'Работает', tg: 'Кор мекунад', en: 'Running' },
  suspended: { ru: 'Приостановлен', tg: 'Боздошта шуд', en: 'Suspended' },
  terminated: { ru: 'Удалён', tg: 'Нест карда шуд', en: 'Terminated' },
  failed: { ru: 'Ошибка выдачи', tg: 'Хатои додан', en: 'Provisioning failed' },
};

export const regionStatusLabel: Dict<RegionStatus> = {
  live: { ru: 'Работает', tg: 'Кор мекунад', en: 'Live' },
  build: { ru: 'Строится', tg: 'Сохта мешавад', en: 'Coming soon' },
  plan: { ru: 'Планируется', tg: 'Ба нақша гирифта шудааст', en: 'Planned' },
  off: { ru: 'Скрыт', tg: 'Пинҳон', en: 'Hidden' },
};

export const orderStatusLabel: Dict<OrderStatus> = {
  draft: { ru: 'Черновик', tg: 'Сиёҳнавис', en: 'Draft' },
  awaiting_payment: { ru: 'Ждёт оплаты', tg: 'Интизори пардохт', en: 'Awaiting payment' },
  paid: { ru: 'Оплачен', tg: 'Пардохт шуд', en: 'Paid' },
  provisioning: { ru: 'Выдаётся', tg: 'Дода мешавад', en: 'Provisioning' },
  completed: { ru: 'Выполнен', tg: 'Иҷро шуд', en: 'Completed' },
  cancelled: { ru: 'Отменён', tg: 'Бекор шуд', en: 'Cancelled' },
  refunded: { ru: 'Возвращён', tg: 'Баргардонида шуд', en: 'Refunded' },
};

export function label<K extends string>(dict: Dict<K>, key: K, locale: Locale): string {
  return dict[key][locale];
}
