import { and, asc, desc, eq, inArray, isNull, lt, ne, sql } from 'drizzle-orm';
import { type Db, accounts, addons, orderItems, orders, osTemplates, plans, provisioningTasks, regions, serviceCredentials, services } from '@ayon/db';
import { AppError } from '@ayon/lib-errors';
import type { OrderStatus } from '@ayon/types';
import type { QueueTask, ServiceDetail, ServiceSummary } from './services.types';
import { OutboxRepository } from '../outbox';

const IN_PROGRESS = ['pending', 'provisioning', 'failed'] as const;
const QUEUE_STATES = ['queued', 'running', 'waiting_human', 'failed'] as const;

interface OrderLink { serviceId: string; orderNumber: number; orderStatus: OrderStatus; orderCreatedAt: Date; paidAt: Date | null; periodMonths: number; osTemplateId: string | null; addonIds: string[] }

/**
 * Услуги аккаунта и очередь ручной выдачи (change add-manual-provisioning, spec service-provisioning).
 * Чужая или несуществующая услуга — 404 service_not_found. Пароль сюда не попадает: service_credentials читаются только ради логина и порта.
 */
export class ServicesRepository {
  constructor(private readonly db: Db) {}

  async listForAccount(accountId: string): Promise<ServiceSummary[]> {
    // Домены — в «Моих доменах» (DomainsRepository), здесь только серверы (add-domain-ordering).
    const rows = await this.baseQuery().where(and(eq(services.accountId, accountId), ne(services.kind, 'domain'))).orderBy(desc(services.createdAt));
    return this.withProgress(rows);
  }

  async getForAccount(accountId: string, id: string): Promise<ServiceDetail> {
    const [row] = await this.baseQuery().where(and(eq(services.id, id), eq(services.accountId, accountId)));
    if (!row) throw new AppError('service_not_found', 'service not found', 404);
    const [summary] = await this.withProgress([row]);
    const links = await this.orderLinks([id]);
    const link = links.get(id);
    const names = await this.catalogNames(link ? [link] : []);
    const [cred] = await this.db.select({ username: serviceCredentials.username, sshPort: serviceCredentials.sshPort })
      .from(serviceCredentials).where(eq(serviceCredentials.serviceId, id)).orderBy(desc(serviceCredentials.createdAt)).limit(1);
    return {
      ...summary!,
      osName: link?.osTemplateId ? names.os.get(link.osTemplateId) ?? link.osTemplateId : null,
      addons: (link?.addonIds ?? []).map((a) => names.addons.get(a) ?? a),
      periodMonths: link?.periodMonths ?? null,
      renewPrice: row.renewPrice,
      access: cred ?? null,
    };
  }

  /** «Очередь выдачи»: незавершённые задачи по сроку, ближайший сверху; всё, что нужно для сборки. */
  async listQueue(): Promise<QueueTask[]> {
    const rows = await this.db.select({
      task: provisioningTasks,
      service: { id: services.id, name: services.name, kind: services.kind, status: services.status },
      account: { id: accounts.id, name: accounts.name },
      plan: { name: plans.name, specs: plans.specs },
      region: { id: regions.id, name: regions.name },
    }).from(provisioningTasks)
      .innerJoin(services, eq(services.id, provisioningTasks.serviceId))
      .innerJoin(accounts, eq(accounts.id, services.accountId))
      .innerJoin(plans, eq(plans.id, services.planId))
      .leftJoin(regions, eq(regions.id, services.regionId))
      .where(inArray(provisioningTasks.state, [...QUEUE_STATES]))
      .orderBy(sql`${provisioningTasks.dueAt} asc nulls last`, asc(provisioningTasks.createdAt));
    const links = await this.orderLinks(rows.map((r) => r.service.id));
    const names = await this.catalogNames([...links.values()]);
    return rows.map((r) => {
      const link = links.get(r.service.id);
      return {
        id: r.task.id, action: r.task.action, state: r.task.state as QueueTask['state'], dueAt: r.task.dueAt, createdAt: r.task.createdAt, lastError: r.task.lastError,
        service: r.service, account: r.account, plan: r.plan, region: r.region?.id ? r.region : null,
        order: link ? { number: link.orderNumber, periodMonths: link.periodMonths } : null,
        osName: link?.osTemplateId ? names.os.get(link.osTemplateId) ?? link.osTemplateId : null,
        addons: (link?.addonIds ?? []).map((a) => names.addons.get(a) ?? a),
      };
    });
  }

  private baseQuery() {
    return this.db.select({
      id: services.id, name: services.name, kind: services.kind, status: services.status, provider: services.provider,
      ipv4: services.ipv4, paidUntil: services.paidUntil, createdAt: services.createdAt, capabilities: services.capabilities, renewPrice: services.renewPrice,
      plan: { name: plans.name, specs: plans.specs }, region: { id: regions.id, name: regions.name },
    }).from(services).innerJoin(plans, eq(plans.id, services.planId)).leftJoin(regions, eq(regions.id, services.regionId));
  }

  private async withProgress(rows: Awaited<ReturnType<ReturnType<ServicesRepository['baseQuery']>['where']>>): Promise<ServiceSummary[]> {
    const pendingIds = rows.filter((r) => (IN_PROGRESS as readonly string[]).includes(r.status)).map((r) => r.id);
    const links = await this.orderLinks(pendingIds);
    const tasks = pendingIds.length
      ? await this.db.select({ serviceId: provisioningTasks.serviceId, dueAt: provisioningTasks.dueAt }).from(provisioningTasks)
        .where(and(inArray(provisioningTasks.serviceId, pendingIds), eq(provisioningTasks.action, 'create'), ne(provisioningTasks.state, 'done')))
      : [];
    return rows.map((r) => {
      const link = links.get(r.id);
      return {
        id: r.id, name: r.name, kind: r.kind, status: r.status, provider: r.provider, plan: r.plan, region: r.region?.id ? r.region : null,
        ipv4: r.ipv4, paidUntil: r.paidUntil, createdAt: r.createdAt, capabilities: r.capabilities,
        progress: link ? {
          orderNumber: link.orderNumber, orderStatus: link.orderStatus, createdAt: link.orderCreatedAt, paidAt: link.paidAt,
          dueAt: tasks.find((t) => t.serviceId === r.id)?.dueAt ?? null,
        } : null,
      };
    });
  }

  /** Позиция заказа, из которой создана услуга: номер заказа, ОС, дополнения, срок. */
  private async orderLinks(serviceIds: string[]): Promise<Map<string, OrderLink>> {
    if (serviceIds.length === 0) return new Map();
    const rows = await this.db.select({
      serviceId: orderItems.serviceId, config: orderItems.config, periodMonths: orderItems.periodMonths,
      orderNumber: orders.number, orderStatus: orders.status, orderCreatedAt: orders.createdAt, paidAt: orders.paidAt,
    }).from(orderItems).innerJoin(orders, eq(orders.id, orderItems.orderId)).where(inArray(orderItems.serviceId, serviceIds));
    return new Map(rows.map((r) => [r.serviceId!, {
      serviceId: r.serviceId!, orderNumber: r.orderNumber, orderStatus: r.orderStatus, orderCreatedAt: r.orderCreatedAt, paidAt: r.paidAt,
      periodMonths: r.periodMonths, osTemplateId: r.config.osTemplateId ?? null, addonIds: r.config.addonIds ?? [],
    }]));
  }

  /**
   * Просроченные задачи у инженера → одно событие provisioning-task-overdue на задачу (change add-notifications, решение 6).
   * Пометка overdue_notified_at и событие — в одной транзакции: несколько копий диспетчера и перезапуск не дают дублей.
   */
  async markOverdueTasks(now = new Date()): Promise<number> {
    return this.db.transaction(async (tx) => {
      const rows = await tx.update(provisioningTasks).set({ overdueNotifiedAt: now })
        .where(and(eq(provisioningTasks.state, 'waiting_human'), lt(provisioningTasks.dueAt, now), isNull(provisioningTasks.overdueNotifiedAt)))
        .returning({ id: provisioningTasks.id });
      for (const r of rows) await OutboxRepository.enqueue(tx, 'provisioning-task-overdue', r.id);
      return rows.length;
    });
  }

  private async catalogNames(links: OrderLink[]) {
    const osIds = [...new Set(links.map((l) => l.osTemplateId).filter((x): x is string => !!x))];
    const addonIds = [...new Set(links.flatMap((l) => l.addonIds))];
    const os = osIds.length ? await this.db.select({ id: osTemplates.id, name: osTemplates.name }).from(osTemplates).where(inArray(osTemplates.id, osIds)) : [];
    const ad = addonIds.length ? await this.db.select({ id: addons.id, name: addons.name }).from(addons).where(inArray(addons.id, addonIds)) : [];
    return { os: new Map(os.map((o) => [o.id, o.name])), addons: new Map(ad.map((a) => [a.id, a.name])) };
  }
}
