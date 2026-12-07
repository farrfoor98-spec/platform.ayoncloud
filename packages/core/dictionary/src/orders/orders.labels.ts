import type { OrderStatus } from '@ayon/types';
import type { Dict } from '../shared';

export const orderStatusLabel: Dict<OrderStatus> = {
  draft: { ru: 'Черновик', tg: 'Сиёҳнавис', en: 'Draft' },
  awaiting_payment: { ru: 'Ждёт оплаты', tg: 'Интизори пардохт', en: 'Awaiting payment' },
  paid: { ru: 'Оплачен', tg: 'Пардохт шуд', en: 'Paid' },
  provisioning: { ru: 'Выдаётся', tg: 'Дода мешавад', en: 'Provisioning' },
  completed: { ru: 'Выполнен', tg: 'Иҷро шуд', en: 'Completed' },
  cancelled: { ru: 'Отменён', tg: 'Бекор шуд', en: 'Cancelled' },
  refunded: { ru: 'Возвращён', tg: 'Баргардонида шуд', en: 'Refunded' },
};
