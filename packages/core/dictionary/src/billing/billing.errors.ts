import type { BillingErrorCode } from '@ayon/types';
import type { Dict } from '../shared';

// ---- Оплата счетов (change add-manual-billing). Тексты — точные формулировки из specs/billing.

export const billingErrorText: Dict<BillingErrorCode> = {
  invoice_not_found: { ru: 'Счёт не найден', tg: 'Ҳисобнома ёфт нашуд', en: 'Invoice not found' },
  invoice_not_open: { ru: 'Счёт уже оплачен', tg: 'Ҳисобнома аллакай пардохт шудааст', en: 'The invoice is already paid' },
};
