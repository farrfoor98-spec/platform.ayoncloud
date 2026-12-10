import type { InvoiceStatus } from '@ayon/types';
import type { Dict } from '../shared';

export const invoiceStatusLabel: Dict<InvoiceStatus> = {
  open: { ru: 'К оплате', tg: 'Барои пардохт', en: 'Unpaid' },
  paid: { ru: 'Оплачен', tg: 'Пардохт шуд', en: 'Paid' },
  void: { ru: 'Аннулирован', tg: 'Бекор карда шуд', en: 'Void' },
};
