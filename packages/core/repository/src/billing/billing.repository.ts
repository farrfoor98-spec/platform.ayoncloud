import { and, asc, desc, eq, ilike, inArray, isNull, lt, ne, or, sql, type SQL } from 'drizzle-orm';
import { type Db, type Tx, accounts, auditLog, invoices, ledgerEntries, orderItems, orders, payments, plans } from '@ayon/db';
import { canSettle } from '@ayon/domain';
import { AppError, NotFoundError } from '@ayon/lib-errors';
import { OrdersRepository } from '../orders/orders.repository';
import { DomainsRepository } from '../domains/domains.repository';
import { OutboxRepository } from '../outbox';
import type {
  AccountInvoices, AdjustInput, AdminInvoiceItem, AdminListQuery, AdminOrderItem, BalanceMismatch, InvoiceDetails,
  Page, RecordPaymentInput, RecordPaymentResult,
} from './billing.types';

const PAGE = 50;

const listColumns = {
  id: invoices.id, number: invoices.number, createdAt: invoices.createdAt, status: invoices.status, kind: invoices.kind,
  total: invoices.total, dueAt: invoices.dueAt, paidAt: invoices.paidAt, orderNumber: orders.number,
};

/** «INV-2026-0311» → счёт 311; «0311» → счёт или заказ 311; «ООО Тест» → null (поиск по названию). */
function numberFromQuery(q: string): { n: number; invoiceOnly: boolean } | null {
  const m = /^(inv-\d{4}-)?0*(\d{1,9})$/i.exec(q);
  return m ? { n: Number(m[2]), invoiceOnly: !!m[1] } : null;
}

function searchWhere(q: string): SQL {
  const num = numberFromQuery(q);
  if (!num) return ilike(accounts.name, nameLike(q));
  return num.invoiceOnly ? eq(invoices.number, num.n) : or(eq(invoices.number, num.n), eq(orders.number, num.n))!;
}

function nameLike(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/**
 * Деньги (change add-manual-billing, spec billing). Журнал только дополняется; accounts.balance_cache
 * меняется в той же транзакции, что и запись журнала. Порядок блокировок: счёт → аккаунт.
 */
export class BillingRepository {
  constructor(private readonly db: Db) {}

  /**
   * Платёж в одной транзакции: повтор (gateway, externalId) — без изменений; иначе платёж, запись журнала
   * «payment», баланс и попытка закрыть счёт с баланса. Счёт не «к оплате» — invoice_not_open.
   */
  async recordPayment(tx: Tx, input: RecordPaymentInput): Promise<RecordPaymentResult> {
    const [invoice] = await tx.select().from(invoices).where(eq(invoices.id, input.invoiceId)).for('update');
    if (!invoice) throw new AppError('invoice_not_found', 'invoice not found', 404);

    const existing = await this.existingPayment(tx, input.gateway, input.externalId);
    if (existing) return existing;
    if (invoice.status !== 'open') throw new AppError('invoice_not_open', 'invoice is not open', 409);

    const [payment] = await tx.insert(payments).values({
      invoiceId: invoice.id, gateway: input.gateway, externalId: input.externalId, amount: input.amount,
      status: 'succeeded', confirmedBy: input.confirmedBy, raw: input.raw ?? null,
    }).onConflictDoNothing({ target: [payments.gateway, payments.externalId] }).returning({ id: payments.id });
    if (!payment) return (await this.existingPayment(tx, input.gateway, input.externalId))!; // параллельный повтор

    await tx.insert(ledgerEntries).values({ accountId: invoice.accountId, amount: input.amount, reason: 'payment', invoiceId: invoice.id, paymentId: payment.id });
    await this.addBalance(tx, invoice.accountId, input.amount);
    if (input.confirmedBy) {
      await tx.insert(auditLog).values({
        actorId: input.confirmedBy, action: 'billing.payment.confirmed', entity: 'invoice', entityId: invoice.id,
        meta: { gateway: input.gateway, documentNumber: input.externalId, amount: input.amount, paymentId: payment.id },
      });
    }
    const settled = await BillingRepository.settleInvoice(tx, invoice.id);
    const [{ balance }] = await tx.select({ balance: accounts.balanceCache }).from(accounts).where(eq(accounts.id, invoice.accountId)) as [{ balance: number }];
    return {
      alreadyRecorded: false, settled, balance,
      invoice: { id: invoice.id, number: invoice.number, createdAt: invoice.createdAt, status: settled ? 'paid' : invoice.status },
    };
  }

  /**
   * Баланс закрывает счёт: если счёт «к оплате» и баланса хватает — запись «charge» на −сумму, счёт оплачен,
   * для заказа — markPaid (услуги и задачи выдачи) и событие order-paid. Вызывается при платеже и при оформлении.
   */
  static async settleInvoice(tx: Tx, invoiceId: string): Promise<boolean> {
    const [invoice] = await tx.select().from(invoices).where(eq(invoices.id, invoiceId)).for('update');
    if (!invoice || invoice.status !== 'open') return false;
    const [account] = await tx.select({ balance: accounts.balanceCache }).from(accounts).where(eq(accounts.id, invoice.accountId)).for('update');
    if (!account || !canSettle(invoice.total, account.balance)) return false;

    const now = new Date();
    await tx.insert(ledgerEntries).values({ accountId: invoice.accountId, amount: -invoice.total, reason: 'charge', invoiceId: invoice.id });
    await tx.update(accounts).set({ balanceCache: sql`${accounts.balanceCache} - ${invoice.total}` }).where(eq(accounts.id, invoice.accountId));
    await tx.update(invoices).set({ status: 'paid', paidAt: now, updatedAt: now }).where(eq(invoices.id, invoice.id));
    if (invoice.orderId) {
      await OrdersRepository.markPaidIn(tx, invoice.orderId);
      await OutboxRepository.enqueue(tx, 'order-paid', invoice.orderId, { orderId: invoice.orderId, invoiceId: invoice.id });
    } else if (invoice.kind === 'renewal' && invoice.serviceId) {
      // Продление домена: задача «Продлить в реестре» (add-domain-ordering).
      await DomainsRepository.renewalPaidIn(tx, invoice.serviceId, now);
    }
    return true;
  }

  /** Корректировка ошибки бухгалтера: новая запись «adjustment», исходные не меняются; аудит с причиной. */
  async adjust(tx: Tx, input: AdjustInput): Promise<void> {
    const [account] = await tx.select({ id: accounts.id }).from(accounts).where(eq(accounts.id, input.accountId)).for('update');
    if (!account) throw new NotFoundError('account');
    const [entry] = await tx.insert(ledgerEntries).values({ accountId: input.accountId, amount: input.amount, reason: 'adjustment' }).returning({ id: ledgerEntries.id });
    await this.addBalance(tx, input.accountId, input.amount);
    await tx.insert(auditLog).values({
      actorId: input.actorId, action: 'billing.ledger.adjusted', entity: 'account', entityId: input.accountId,
      meta: { amount: input.amount, reason: input.reason, ledgerEntryId: entry!.id },
    });
  }

  /** Аккаунты, у которых balance_cache не равен сумме журнала (для ночной проверки). */
  async findBalanceMismatches(): Promise<BalanceMismatch[]> {
    const rows = await this.db.execute<{ account_id: string; balance_cache: number; ledger_sum: number }>(sql`
      SELECT a.id AS account_id, a.balance_cache, COALESCE(SUM(l.amount), 0)::int AS ledger_sum
      FROM accounts a LEFT JOIN ledger_entries l ON l.account_id = a.id
      GROUP BY a.id, a.balance_cache
      HAVING a.balance_cache <> COALESCE(SUM(l.amount), 0)`);
    return [...rows].map((r) => ({ accountId: r.account_id, balanceCache: Number(r.balance_cache), ledgerSum: Number(r.ledger_sum) }));
  }

  /** «Счета и оплата»: баланс и все счета аккаунта, новые сверху. */
  async listForAccount(accountId: string): Promise<AccountInvoices> {
    const [account] = await this.db.select({ balance: accounts.balanceCache }).from(accounts).where(eq(accounts.id, accountId));
    const rows = await this.db.select(listColumns).from(invoices).leftJoin(orders, eq(orders.id, invoices.orderId))
      .where(eq(invoices.accountId, accountId)).orderBy(desc(invoices.createdAt), desc(invoices.number));
    return { balance: account?.balance ?? 0, invoices: rows };
  }

  /** Счёт аккаунта со строками для страницы и PDF. Чужой или несуществующий — null. */
  async getForAccount(accountId: string, invoiceId: string): Promise<InvoiceDetails | null> {
    const [row] = await this.db.select({ ...listColumns, accountId: invoices.accountId, snapshot: invoices.billingSnapshot, orderId: orders.id, orderStatus: orders.status, account: accounts })
      .from(invoices).innerJoin(accounts, eq(accounts.id, invoices.accountId)).leftJoin(orders, eq(orders.id, invoices.orderId))
      .where(and(eq(invoices.id, invoiceId), eq(invoices.accountId, accountId)));
    if (!row) return null;
    const lines = row.orderId
      ? await this.db.select({ name: plans.name, config: orderItems.config, periodMonths: orderItems.periodMonths, price: orderItems.price })
        .from(orderItems).innerJoin(plans, eq(plans.id, orderItems.planId)).where(eq(orderItems.orderId, row.orderId)).orderBy(asc(orderItems.id))
      : [];
    const { snapshot, orderId, orderStatus, account, ...item } = row;
    return {
      ...item,
      balance: account.balanceCache,
      order: orderId && row.orderNumber !== null ? { id: orderId, number: row.orderNumber, status: orderStatus! } : null,
      billTo: snapshot ?? { kind: account.kind, name: account.name, taxId: account.taxId, legalAddress: account.legalAddress },
      lines: lines.map((l) => ({ name: l.name, hostname: l.config.hostname ?? l.config.domainName ?? null, periodMonths: l.periodMonths, price: l.price })),
    };
  }

  /** «Платежи»: неоплаченные сверху, затем новые; поиск по номеру счёта или заказа и названию клиента. */
  async listForAdmin(query: AdminListQuery): Promise<Page<AdminInvoiceItem>> {
    const where: SQL[] = [];
    if (query.status) where.push(eq(invoices.status, query.status as 'open'));
    const q = query.q?.trim();
    if (q) where.push(searchWhere(q));
    const offset = query.offset ?? 0;
    const rows = await this.db.select({ ...listColumns, account: { id: accounts.id, name: accounts.name, balance: accounts.balanceCache } })
      .from(invoices).innerJoin(accounts, eq(accounts.id, invoices.accountId)).leftJoin(orders, eq(orders.id, invoices.orderId))
      .where(where.length ? and(...where) : undefined)
      .orderBy(sql`(${invoices.status} = 'open') DESC`, desc(invoices.createdAt), desc(invoices.number))
      .limit(PAGE + 1).offset(offset);
    return { items: rows.slice(0, PAGE), hasMore: rows.length > PAGE };
  }

  /** «Заказы»: все заказы, новые сверху; фильтр по статусу, поиск по номеру заказа или счёта и названию клиента. */
  async listOrdersForAdmin(query: AdminListQuery): Promise<Page<AdminOrderItem>> {
    const where: SQL[] = [ne(orders.status, 'draft')];
    if (query.status) where.push(eq(orders.status, query.status as 'paid'));
    const q = query.q?.trim();
    if (q) where.push(searchWhere(q));
    const rows = await this.db.select({
      id: orders.id, number: orders.number, createdAt: orders.createdAt, status: orders.status, total: orders.total,
      account: { id: accounts.id, name: accounts.name },
      invoiceId: invoices.id, invoiceNumber: invoices.number, invoiceCreatedAt: invoices.createdAt, invoiceStatus: invoices.status, invoiceDueAt: invoices.dueAt,
    }).from(orders).innerJoin(accounts, eq(accounts.id, orders.accountId))
      .leftJoin(invoices, and(eq(invoices.orderId, orders.id), eq(invoices.kind, 'order')))
      .where(and(...where)).orderBy(desc(orders.createdAt), desc(orders.number))
      .limit(PAGE + 1).offset(query.offset ?? 0);
    const page = rows.slice(0, PAGE);
    const lines = page.length
      ? await this.db.select({ orderId: orderItems.orderId, planName: plans.name, config: orderItems.config })
        .from(orderItems).innerJoin(plans, eq(plans.id, orderItems.planId)).where(inArray(orderItems.orderId, page.map((r) => r.id))).orderBy(asc(orderItems.id))
      : [];
    return {
      hasMore: rows.length > PAGE,
      items: page.map(({ invoiceId, invoiceNumber, invoiceCreatedAt, invoiceStatus, invoiceDueAt, ...o }) => ({
        ...o,
        lines: lines.filter((l) => l.orderId === o.id).map((l) => ({ planName: l.planName, hostname: l.config.hostname ?? l.config.domainName ?? null })),
        invoice: invoiceId ? { id: invoiceId, number: invoiceNumber!, createdAt: invoiceCreatedAt!, status: invoiceStatus!, dueAt: invoiceDueAt } : null,
      })),
    };
  }

  /**
   * Открытые счета с прошедшим сроком оплаты → одно событие invoice-overdue на счёт (change add-notifications, решение 6).
   * Пометка overdue_notified_at и событие — в одной транзакции.
   */
  async markOverdueInvoices(now = new Date()): Promise<number> {
    return this.db.transaction(async (tx) => {
      const rows = await tx.update(invoices).set({ overdueNotifiedAt: now })
        .where(and(eq(invoices.status, 'open'), lt(invoices.dueAt, now), isNull(invoices.overdueNotifiedAt)))
        .returning({ id: invoices.id });
      for (const r of rows) await OutboxRepository.enqueue(tx, 'invoice-overdue', r.id, { invoiceId: r.id });
      return rows.length;
    });
  }

  private async existingPayment(tx: Tx, gateway: string, externalId: string): Promise<RecordPaymentResult | null> {
    const [row] = await tx.select({ invoice: invoices, balance: accounts.balanceCache })
      .from(payments).innerJoin(invoices, eq(invoices.id, payments.invoiceId)).innerJoin(accounts, eq(accounts.id, invoices.accountId))
      .where(and(eq(payments.gateway, gateway), eq(payments.externalId, externalId)));
    if (!row) return null;
    const { invoice } = row;
    return { alreadyRecorded: true, settled: false, balance: row.balance, invoice: { id: invoice.id, number: invoice.number, createdAt: invoice.createdAt, status: invoice.status } };
  }

  private async addBalance(tx: Tx, accountId: string, amount: number) {
    await tx.update(accounts).set({ balanceCache: sql`${accounts.balanceCache} + ${amount}` }).where(eq(accounts.id, accountId));
  }
}

