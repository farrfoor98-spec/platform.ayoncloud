import { z } from 'zod';

/** Счёт: к оплате → оплачен; аннулирован — вручную, отдельным изменением. */
export const InvoiceStatus = z.enum(['open', 'paid', 'void']);
export type InvoiceStatus = z.infer<typeof InvoiceStatus>;

export const InvoiceKind = z.enum(['order', 'renewal', 'topup']);
export type InvoiceKind = z.infer<typeof InvoiceKind>;

/** Способ оплаты (payments.gateway). Этап 1 — только перевод по счёту. */
export const MANUAL_INVOICE_GATEWAY = 'manual_invoice';
