import { z } from 'zod';
import { InvoiceKind, InvoiceStatus, OrderStatus } from '@ayon/types';

/** Счета и оплата (change add-manual-billing). Суммы — целые дирамы; экран показывает их в сомони через Money. Даты — ISO. */

export const InvoiceIdParams = z.object({ id: z.string().uuid() });

export const InvoiceListItemDto = z.object({
  id: z.string().uuid(), number: z.number().int(), label: z.string(), createdAt: z.string(),
  status: InvoiceStatus, kind: InvoiceKind, total: z.number().int(),
  dueAt: z.string().nullable(), paidAt: z.string().nullable(), orderNumber: z.number().int().nullable(),
});
export type InvoiceListItemDto = z.infer<typeof InvoiceListItemDto>;

export const InvoicesDto = z.object({ balance: z.number().int(), invoices: z.array(InvoiceListItemDto) });
export type InvoicesDto = z.infer<typeof InvoicesDto>;

/** Реквизиты получателя (AYON) — из переменных окружения COMPANY_*. */
export const PayeeDto = z.object({
  name: z.string(), taxId: z.string(), address: z.string(), bank: z.string(), bankBic: z.string(), account: z.string(),
  /** Образцы вместо настоящих реквизитов (не production, COMPANY_* не заданы). */
  sample: z.boolean(),
});
export type PayeeDto = z.infer<typeof PayeeDto>;

export const InvoiceDto = InvoiceListItemDto.extend({
  balance: z.number().int(),
  /** Сколько осталось перевести: max(сумма − баланс, 0). У оплаченного счёта — 0. */
  amountDue: z.number().int(),
  overdue: z.boolean(),
  purpose: z.string(),
  payee: PayeeDto,
  order: z.object({ number: z.number().int(), status: OrderStatus }).nullable(),
  lines: z.array(z.object({ name: z.string(), hostname: z.string().nullable(), periodMonths: z.number().int(), price: z.number().int() })),
});
export type InvoiceDto = z.infer<typeof InvoiceDto>;

const AdminListQuery = z.object({
  q: z.string().trim().max(200).default(''),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
});

export const AdminInvoicesQuery = AdminListQuery.extend({ status: InvoiceStatus.optional() });

export const AdminInvoiceDto = InvoiceListItemDto.extend({
  account: z.object({ id: z.string().uuid(), name: z.string(), balance: z.number().int() }),
  amountDue: z.number().int(),
});
export type AdminInvoiceDto = z.infer<typeof AdminInvoiceDto>;

export const AdminInvoicesDto = z.object({ items: z.array(AdminInvoiceDto), hasMore: z.boolean() });
export type AdminInvoicesDto = z.infer<typeof AdminInvoicesDto>;

/** Подтверждение перевода бухгалтером: сумма в дирамах и номер платёжного поручения. */
export const ConfirmPaymentBody = z.object({
  amount: z.number().int().positive().max(1_000_000_000),
  documentNumber: z.string().trim().min(1, 'field_required').max(64),
});
export type ConfirmPaymentBody = z.infer<typeof ConfirmPaymentBody>;

export const ConfirmPaymentDto = z.object({
  /** Платёжка с этим номером уже зачислена — ничего не изменилось; invoice — счёт первого зачисления. */
  alreadyRecorded: z.boolean(),
  settled: z.boolean(),
  balance: z.number().int(),
  invoice: z.object({ id: z.string().uuid(), label: z.string(), status: InvoiceStatus }),
});
export type ConfirmPaymentDto = z.infer<typeof ConfirmPaymentDto>;

export const AdminOrdersQuery = AdminListQuery.extend({ status: OrderStatus.optional() });

export const AdminOrderDto = z.object({
  id: z.string().uuid(), number: z.number().int(), createdAt: z.string(), status: OrderStatus, total: z.number().int(),
  account: z.object({ id: z.string().uuid(), name: z.string() }),
  lines: z.array(z.object({ planName: z.string(), hostname: z.string().nullable() })),
  invoice: z.object({ id: z.string().uuid(), label: z.string(), status: InvoiceStatus, dueAt: z.string().nullable() }).nullable(),
});
export type AdminOrderDto = z.infer<typeof AdminOrderDto>;

export const AdminOrdersDto = z.object({ items: z.array(AdminOrderDto), hasMore: z.boolean() });
export type AdminOrdersDto = z.infer<typeof AdminOrdersDto>;
