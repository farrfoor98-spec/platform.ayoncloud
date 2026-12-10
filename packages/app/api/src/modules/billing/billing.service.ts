import { Inject, Injectable } from '@nestjs/common';
import { type Db } from '@ayon/db';
import type {
  AdminInvoicesDto, AdminOrdersDto, ConfirmPaymentBody, ConfirmPaymentDto, InvoiceDto, InvoiceListItemDto, InvoicesDto, PayeeDto,
} from '@ayon/schema';
import { amountDue, invoiceLabel } from '@ayon/domain';
import { BillingRepository, type AdminListQuery, type InvoiceListItem } from '@ayon/repository';
import { MANUAL_INVOICE_GATEWAY } from '@ayon/types';
import { AppError } from '@ayon/lib-errors';
import { DB, PROVIDERS } from '../../composition/tokens';
import type { Providers } from '../../composition/providers';
import { payeeFromEnv } from './company';
import { renderInvoicePdf } from './invoice-pdf';

const notFound = () => new AppError('invoice_not_found', 'invoice not found', 404);
const iso = (d: Date | null) => (d ? d.toISOString() : null);

function listItem(i: InvoiceListItem): InvoiceListItemDto {
  return {
    id: i.id, number: i.number, label: invoiceLabel(i.number, i.createdAt), createdAt: i.createdAt.toISOString(),
    status: i.status, kind: i.kind, total: i.total, dueAt: iso(i.dueAt), paidAt: iso(i.paidAt), orderNumber: i.orderNumber,
  };
}

/** Назначение платежа — в платёжке банка, поэтому всегда по-русски. */
export const paymentPurpose = (label: string) => `Оплата по счёту ${label}`;

/**
 * Счета и оплата (change add-manual-billing, spec billing). Деньги и списки — BillingRepository;
 * здесь — права, реквизиты AYON, перевод в DTO и PDF.
 */
@Injectable()
export class BillingService {
  private readonly billing: BillingRepository;
  private readonly payee: PayeeDto;
  constructor(@Inject(DB) private readonly db: Db, @Inject(PROVIDERS) private readonly providers: Providers) {
    this.billing = new BillingRepository(db);
    this.payee = payeeFromEnv();
  }

  async list(accountId: string | null): Promise<InvoicesDto> {
    if (!accountId) return { balance: 0, invoices: [] };
    const r = await this.billing.listForAccount(accountId);
    return { balance: r.balance, invoices: r.invoices.map(listItem) };
  }

  async get(accountId: string | null, id: string, now = new Date()): Promise<InvoiceDto> {
    const inv = accountId ? await this.billing.getForAccount(accountId, id) : null;
    if (!inv) throw notFound();
    const base = listItem(inv);
    const open = inv.status === 'open';
    return {
      ...base,
      balance: inv.balance,
      amountDue: open ? amountDue(inv.total, inv.balance) : 0,
      overdue: open && !!inv.dueAt && inv.dueAt < now,
      purpose: paymentPurpose(base.label),
      payee: this.payee,
      order: inv.order ? { number: inv.order.number, status: inv.order.status } : null,
      lines: inv.lines,
    };
  }

  async pdf(accountId: string | null, id: string): Promise<{ filename: string; body: Buffer }> {
    const inv = accountId ? await this.billing.getForAccount(accountId, id) : null;
    if (!inv) throw notFound();
    const label = invoiceLabel(inv.number, inv.createdAt);
    const body = await renderInvoicePdf({
      label, createdAt: inv.createdAt, dueAt: inv.dueAt, status: inv.status, total: inv.total,
      purpose: paymentPurpose(label), payee: this.payee, billTo: inv.billTo, lines: inv.lines,
    });
    return { filename: `${label}.pdf`, body };
  }

  async adminInvoices(q: AdminListQuery): Promise<AdminInvoicesDto> {
    const r = await this.billing.listForAdmin(q);
    return {
      hasMore: r.hasMore,
      items: r.items.map((i) => ({ ...listItem(i), account: i.account, amountDue: i.status === 'open' ? amountDue(i.total, i.account.balance) : 0 })),
    };
  }

  /** Перевод подтверждает бухгалтер: платёж manual_invoice с номером платёжки, аудит — в репозитории. */
  async confirm(invoiceId: string, body: ConfirmPaymentBody, staffId: string): Promise<ConfirmPaymentDto> {
    const gateway = this.providers.gateways.get(MANUAL_INVOICE_GATEWAY).id;
    const r = await this.db.transaction((tx) => this.billing.recordPayment(tx, {
      invoiceId, gateway, externalId: body.documentNumber, amount: body.amount, confirmedBy: staffId,
    }));
    return {
      alreadyRecorded: r.alreadyRecorded, settled: r.settled, balance: r.balance,
      invoice: { id: r.invoice.id, label: invoiceLabel(r.invoice.number, r.invoice.createdAt), status: r.invoice.status },
    };
  }

  async adminOrders(q: AdminListQuery): Promise<AdminOrdersDto> {
    const r = await this.billing.listOrdersForAdmin(q);
    return {
      hasMore: r.hasMore,
      items: r.items.map((o) => ({
        id: o.id, number: o.number, createdAt: o.createdAt.toISOString(), status: o.status, total: o.total, account: o.account, lines: o.lines,
        invoice: o.invoice ? { id: o.invoice.id, label: invoiceLabel(o.invoice.number, o.invoice.createdAt), status: o.invoice.status, dueAt: iso(o.invoice.dueAt) } : null,
      })),
    };
  }
}
