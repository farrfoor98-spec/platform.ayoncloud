import type { BillingSnapshot } from '@ayon/db';
import type { InvoiceKind, InvoiceStatus, OrderStatus } from '@ayon/types';

/** Платёж из любого источника (change add-manual-billing). Суммы — дирамы. */
export interface RecordPaymentInput {
  invoiceId: string;
  gateway: string;
  /** Идентификатор транзакции у шлюза или номер платёжного поручения. */
  externalId: string;
  amount: number;
  /** Сотрудник, подтвердивший перевод; есть — пишется аудит. */
  confirmedBy?: string;
  raw?: unknown;
}

export interface InvoiceRef { id: string; number: number; createdAt: Date; status: InvoiceStatus }

export interface RecordPaymentResult {
  /** Платёж с тем же (gateway, externalId) уже был: ничего не изменилось. */
  alreadyRecorded: boolean;
  /** Счёт, по которому платёж зачислен (при повторе — счёт первого зачисления). */
  invoice: InvoiceRef;
  /** Счёт закрыт этим платежом. */
  settled: boolean;
  balance: number;
}

export interface AdjustInput { accountId: string; amount: number; actorId: string; reason: string }

export interface BalanceMismatch { accountId: string; balanceCache: number; ledgerSum: number }

export interface InvoiceListItem {
  id: string; number: number; createdAt: Date; status: InvoiceStatus; kind: InvoiceKind;
  total: number; dueAt: Date | null; paidAt: Date | null; orderNumber: number | null;
}

export interface AccountInvoices { balance: number; invoices: InvoiceListItem[] }

export interface InvoiceLine { name: string; hostname: string | null; periodMonths: number; price: number }

export interface InvoiceDetails extends InvoiceListItem {
  accountId: string;
  balance: number;
  order: { id: string; number: number; status: OrderStatus } | null;
  /** Снимок на момент оформления; у старых счетов без снимка — текущие данные аккаунта. */
  billTo: BillingSnapshot;
  lines: InvoiceLine[];
}

export interface AdminListQuery { q?: string; status?: string; offset?: number }

export interface AdminInvoiceItem extends InvoiceListItem {
  account: { id: string; name: string; balance: number };
}

export interface AdminOrderItem {
  id: string; number: number; createdAt: Date; status: OrderStatus; total: number;
  account: { id: string; name: string };
  lines: { planName: string; hostname: string | null }[];
  invoice: { id: string; number: number; createdAt: Date; status: InvoiceStatus; dueAt: Date | null } | null;
}

export interface Page<T> { items: T[]; hasMore: boolean }
