import { z } from 'zod';
import { OrderStatus } from '@ayon/types';

/** Срок заказа сервера в месяцах. */
export const PeriodMonths = z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]);

/** Расчёт цены без записи (change add-vps-ordering). Цены считает только сервер. */
export const QuoteBody = z.object({
  planId: z.string().uuid(),
  periodMonths: PeriodMonths,
  addonIds: z.array(z.string().uuid()).default([]),
});

/** Суммы — целые дирамы; экран показывает их в сомони через Money. renewPrice — продление за месяц. */
export const QuoteDto = z.object({
  full: z.number().int(), discount: z.number().int(), total: z.number().int(),
  renewPrice: z.number().int(), discountPercent: z.number().int(),
});

/**
 * Оформление VPS. expectedTotal — итог, который видел клиент (дирамы): выше серверного → заказ по серверному,
 * ниже → 409 price_changed. Цена позиции из запроса не принимается.
 */
export const CreateVpsOrderBody = z.object({
  planId: z.string().uuid(),
  regionId: z.string().min(1),
  osTemplateId: z.string().min(1),
  periodMonths: PeriodMonths,
  hostname: z.string().regex(/^[a-z0-9-]{1,63}$/, 'hostname_invalid'),
  addonIds: z.array(z.string().uuid()).default([]),
  expectedTotal: z.number().int().nonnegative(),
  acceptTerms: z.boolean().refine((v) => v, 'terms_required').transform(() => true as const),
});

/** Выделенный сервер оформляется тем же телом; тип позиции берётся из тарифа. */
export const CreateDedicatedOrderBody = CreateVpsOrderBody;

export const OrderDto = z.object({
  id: z.string().uuid(), number: z.number().int(), status: OrderStatus,
  total: z.number().int(), invoiceNumber: z.number().int().nullable(),
});

/** Ответ оформления: заказ и счёт; label — «INV-2026-0042», dueAt — срок оплаты (ISO). */
export const CheckoutDto = OrderDto.extend({
  /** paidFromBalance — счёт сразу оплачен с баланса, заказ уже в выдаче (add-manual-billing). */
  invoice: z.object({ id: z.string().uuid(), number: z.number().int(), label: z.string(), total: z.number().int(), dueAt: z.string(), paidFromBalance: z.boolean() }),
});
export type CheckoutDto = z.infer<typeof CheckoutDto>;
export type QuoteDto = z.infer<typeof QuoteDto>;
