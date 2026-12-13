import { and, eq, inArray } from 'drizzle-orm';
import { type Db, type Tx, accounts, addons, invoices, orderItems, orders, osTemplates, periodDiscounts, planOsTemplates, planRegions, plans, provisioningTasks, regions, services } from '@ayon/db';
import { assertOrderTransition, invoiceDueAt, planStatus, provisioningDueAt } from '@ayon/domain';
import { NotFoundError } from '@ayon/lib-errors';
import { OutboxRepository } from '../outbox';
import { BillingRepository } from '../billing/billing.repository';
import { DomainsRepository } from '../domains/domains.repository';
import type { CheckoutInput, CheckoutResult, MarkPaidResult, OrderContext, OrderContextQuery } from './orders.types';

/**
 * Заказы (change add-vps-ordering, spec ordering). Проверки и цена — в сервисе заказа (app/api) по правилам @ayon/domain;
 * здесь — чтение данных для них и запись заказа, счёта, услуг и задач выдачи в транзакции вызывающего.
 */
export class OrdersRepository {
  constructor(private readonly db: Db) {}

  /** Тариф, регион, образ, дополнения и скидка за срок — для quote и оформления. Внутри оформления передавайте tx. */
  async context(q: OrderContextQuery, tx: Tx | Db = this.db): Promise<OrderContext> {
    const [planRow] = await tx.select().from(plans).where(eq(plans.id, q.planId));
    const [regionIds, osIds] = planRow
      ? await Promise.all([
        tx.select({ id: planRegions.regionId }).from(planRegions).where(eq(planRegions.planId, planRow.id)),
        tx.select({ id: planOsTemplates.osTemplateId }).from(planOsTemplates).where(eq(planOsTemplates.planId, planRow.id)),
      ])
      : [[], []];
    const [region] = q.regionId ? await tx.select({ id: regions.id, status: regions.status }).from(regions).where(eq(regions.id, q.regionId)) : [];
    const [os] = q.osTemplateId ? await tx.select({ id: osTemplates.id, isActive: osTemplates.isActive }).from(osTemplates).where(eq(osTemplates.id, q.osTemplateId)) : [];
    const addonRows = q.addonIds.length ? await tx.select({ id: addons.id, priceMonthly: addons.priceMonthly }).from(addons).where(inArray(addons.id, q.addonIds)) : [];
    const [discount] = await tx.select().from(periodDiscounts).where(eq(periodDiscounts.months, q.periodMonths));
    return {
      plan: planRow ? {
        id: planRow.id, kind: planRow.kind, status: planStatus(planRow), priceMonthly: planRow.priceMonthly, specs: planRow.specs,
        regionIds: regionIds.map((r) => r.id), osIds: osIds.map((o) => o.id),
      } : null,
      region: region ?? null,
      os: os ?? null,
      addons: addonRows,
      discountPercent: discount?.percent ?? 0,
    };
  }

  /**
   * Оформление: заказ сразу «ждёт оплаты» (черновик не сохраняется), позиции с ценой и ценой продления,
   * счёт с номером из invoice_number_seq и сроком оплаты, событие invoice-created. Всё или ничего — в tx вызывающего.
   */
  async checkout(tx: Tx, input: CheckoutInput): Promise<CheckoutResult> {
    assertOrderTransition('draft', 'awaiting_payment');
    const [order] = await tx.insert(orders).values({
      accountId: input.accountId, status: 'awaiting_payment', total: input.total, createdBy: input.userId, termsAcceptedAt: input.termsAcceptedAt,
    }).returning();
    await tx.insert(orderItems).values(input.items.map((i) => ({ orderId: order!.id, ...i })));
    const now = new Date();
    const [account] = await tx.select().from(accounts).where(eq(accounts.id, input.accountId));
    if (!account) throw new NotFoundError('account');
    const [invoice] = await tx.insert(invoices).values({
      accountId: input.accountId, orderId: order!.id, kind: 'order', total: input.total, dueAt: invoiceDueAt(now), createdAt: now,
      billingSnapshot: { kind: account.kind, name: account.name, taxId: account.taxId, legalAddress: account.legalAddress },
    }).returning();
    await OutboxRepository.enqueue(tx, 'invoice-created', invoice!.id, { invoiceId: invoice!.id, orderId: order!.id });
    // Баланса хватает — счёт сразу оплачен с баланса, заказ уходит в выдачу (add-manual-billing, «Checkout pays from balance»).
    const paidFromBalance = await BillingRepository.settleInvoice(tx, invoice!.id);
    return {
      order: { id: order!.id, number: order!.number, status: paidFromBalance ? 'provisioning' : order!.status, total: order!.total },
      invoice: { id: invoice!.id, number: invoice!.number, total: invoice!.total, dueAt: invoice!.dueAt!, createdAt: invoice!.createdAt, paidFromBalance },
    };
  }

  /**
   * Заказ оплачен (вызывает биллинг в своей транзакции оплаты): ждёт оплаты → оплачен → выдаётся;
   * по каждой позиции — услуга «ожидает выдачи», задача выдачи create и событие provisioning-task-created.
   * Заказ не в «ждёт оплаты» → invalid_transition, ничего не создаётся.
   */
  async markPaid(orderId: string, tx: Tx): Promise<MarkPaidResult> {
    return OrdersRepository.markPaidIn(tx, orderId);
  }

  /** То же, что markPaid, без экземпляра: его зовёт BillingRepository.settleInvoice. */
  static async markPaidIn(tx: Tx, orderId: string): Promise<MarkPaidResult> {
    const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for('update');
    if (!order) throw new NotFoundError('order');
    assertOrderTransition(order.status, 'paid');
    assertOrderTransition('paid', 'provisioning');
    const now = new Date();
    await tx.update(orders).set({ status: 'provisioning', paidAt: now, updatedAt: now }).where(eq(orders.id, orderId));
    const items = await tx.select({ item: orderItems, plan: plans }).from(orderItems).innerJoin(plans, eq(plans.id, orderItems.planId)).where(eq(orderItems.orderId, orderId));
    const result: MarkPaidResult = { serviceIds: [], taskIds: [] };
    for (const { item, plan } of items) {
      const [svc] = await tx.insert(services).values({
        accountId: order.accountId, planId: plan.id, regionId: item.regionId, kind: plan.kind,
        name: item.config.hostname ?? item.config.domainName ?? plan.code, provider: plan.provisioner, renewPrice: item.renewPrice,
      }).returning({ id: services.id });
      await tx.update(orderItems).set({ serviceId: svc!.id }).where(and(eq(orderItems.id, item.id), eq(orderItems.orderId, orderId)));
      result.serviceIds.push(svc!.id);
      // Домен: строка domains с данными владельца; имя уже занято другим клиентом AYON — сразу «Имя занято» (add-domain-ordering).
      if (plan.kind === 'domain' && item.config.domainName) {
        const created = await DomainsRepository.createForPaidItemIn(tx, {
          accountId: order.accountId, serviceId: svc!.id, fqdn: item.config.domainName, registrant: item.config.registrant ?? '',
        });
        if (created === 'taken') {
          await DomainsRepository.refundTakenIn(tx, { serviceId: svc!.id, fqdn: item.config.domainName });
          continue;
        }
      }
      const [task] = await tx.insert(provisioningTasks).values({ serviceId: svc!.id, action: 'create', dueAt: provisioningDueAt(now) }).returning({ id: provisioningTasks.id });
      await OutboxRepository.enqueue(tx, 'provisioning-task-created', task!.id, { orderId, serviceId: svc!.id });
      result.taskIds.push(task!.id);
    }
    return result;
  }
}
