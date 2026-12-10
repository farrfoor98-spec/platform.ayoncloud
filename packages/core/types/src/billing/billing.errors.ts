import { z } from 'zod';

/** Коды ошибок оплаты (change add-manual-billing). Текст для человека — в @ayon/dictionary (billingErrorText). */
export const BillingErrorCode = z.enum(['invoice_not_found', 'invoice_not_open']);
export type BillingErrorCode = z.infer<typeof BillingErrorCode>;
