import { and, asc, desc, eq, gt, inArray, lte, sql } from 'drizzle-orm';
import {
  type Db, type Tx, accounts, accountMembers, auditLog, dnsRecords, domains, invoices, ledgerEntries, orderItems, orders, plans, provisioningTasks, services, users,
} from '@ayon/db';
import { AYON_NAMESERVERS, DomainZone, type DomainStatus, type DomainTaskKind } from '@ayon/types';
import type { FieldCrypto } from '@ayon/lib-field-crypto';
import { AppError, NotFoundError } from '@ayon/lib-errors';
import {
  type PassportData, type RegistrantContact, assertOrderTransition, assertServiceTransition, canEditDns, canRenewDomain, daysUntil, deletedFqdn,
  displayFqdn, domainStatus, invoiceDueAt, isAutoRenewDue, isDeletedFqdn, isValidNewExpiry, provisioningDueAt, registrantContact, reminderToSend, usesAyonNameservers,
  validateNameservers,
} from '@ayon/domain';
import { OutboxRepository } from '../outbox';
import { BillingRepository } from '../billing/billing.repository';
import type { CompleteDomainTaskInput, DomainItem, DomainTaskInfo, DomainZoneOffer, ExpiredDomain, RenewalRun, SealedRegistrant, ZoneState } from './domains.types';

const DAY_MS = 86_400_000;
const TASK_KIND: Record<string, DomainTaskKind> = { create: 'register', renew_domain: 'renew', set_nameservers: 'nameservers' };

/**
 * Домены (change add-domain-ordering, spec domains). Домен — услуга services.kind = 'domain' и строка domains.
 * Данные владельца шифруются здесь и расшифровываются только для задачи регистрации (с аудитом).
 * Чужой домен — 404, как будто его нет (spec domains → Domain access by account).
 */
export class DomainsRepository {
  constructor(private readonly db: Db, private readonly crypto: FieldCrypto) {}

  // ---------------------------------------------------------------- оформление

  /**
   * Зоны в продаже (plans.kind = 'domain', в наличии и публичные; design, «Каталог»): цена регистрации и продления за год.
   * Две строки одной зоны — берётся новая.
   */
  async zones(tx: Tx | Db = this.db): Promise<DomainZoneOffer[]> {
    const rows = await tx.select({ id: plans.id, specs: plans.specs, price: plans.priceMonthly, provisioner: plans.provisioner }).from(plans)
      .where(and(eq(plans.kind, 'domain'), eq(plans.inStock, true), eq(plans.isPublic, true))).orderBy(desc(plans.createdAt));
    const out = new Map<DomainZone, DomainZoneOffer>();
    for (const r of rows) {
      const zone = DomainZone.safeParse((r.specs as { tld?: string }).tld);
      if (!zone.success || out.has(zone.data)) continue;
      const renew = (r.specs as { renewPrice?: number }).renewPrice;
      out.set(zone.data, { planId: r.id, zone: zone.data, price: r.price, renewPrice: typeof renew === 'number' ? renew : r.price, provisioner: r.provisioner });
    }
    return DomainZone.options.filter((z) => out.has(z)).map((z) => out.get(z)!);
  }

  /** Данные владельца аккаунта для заказа: зашифрованный контакт или список пропущенных полей (spec domains → Registrant data). */
  async sealRegistrant(accountId: string): Promise<SealedRegistrant> {
    const [a] = await this.db.select({
      kind: accounts.kind, name: accounts.name, taxId: accounts.taxId, legalAddress: accounts.legalAddress, passport: accounts.identityDocumentEncrypted,
    }).from(accounts).where(eq(accounts.id, accountId));
    if (!a) throw new NotFoundError('account');
    const [owner] = await this.db.select({ fullName: users.fullName, phone: users.phoneEncrypted }).from(accountMembers)
      .innerJoin(users, eq(users.id, accountMembers.userId))
      .where(and(eq(accountMembers.accountId, accountId), eq(accountMembers.role, 'owner'))).orderBy(asc(users.createdAt)).limit(1);
    const r = registrantContact({
      kind: a.kind, name: a.name, taxId: a.taxId, legalAddress: a.legalAddress,
      ownerFullName: owner?.fullName ?? null,
      ownerPhone: owner?.phone ? this.crypto.decrypt(owner.phone) : null,
      passport: a.passport ? JSON.parse(this.crypto.decrypt(a.passport)) as PassportData : null,
    });
    return r.ok ? { ok: true, sealed: this.crypto.encrypt(JSON.stringify(r.contact)) } : { ok: false, missing: r.missing };
  }

  /** Имена, уже занятые у клиентов AYON (кроме удалённых из реестра): поиск показывает их «Занят» без реестра. */
  async takenNames(fqdns: string[], tx: Tx | Db = this.db): Promise<Set<string>> {
    if (!fqdns.length) return new Set();
    const rows = await tx.select({ fqdn: domains.fqdn }).from(domains).where(inArray(domains.fqdn, fqdns));
    return new Set(rows.map((r) => r.fqdn));
  }

  /**
   * Оплачена позиция-домен (зовёт OrdersRepository.markPaidIn в транзакции оплаты): строка domains с данными владельца.
   * Имя уже занято другим клиентом AYON → 'taken': вызывающий проводит позицию по «Имя занято» (design, решение 1).
   */
  static async createForPaidItemIn(tx: Tx, v: { accountId: string; serviceId: string; fqdn: string; registrant: string }): Promise<'created' | 'taken'> {
    const rows = await tx.insert(domains).values({
      serviceId: v.serviceId, accountId: v.accountId, fqdn: v.fqdn, registrantContactEncrypted: v.registrant, nameservers: [...AYON_NAMESERVERS],
    }).onConflictDoNothing({ target: domains.fqdn }).returning({ id: domains.id });
    return rows.length ? 'created' : 'taken';
  }

  /**
   * «Имя занято»: услуга «ошибка выдачи», сумма позиции — на баланс (запись refund), письмо клиенту.
   * Если так вернулись все позиции заказа — заказ «возврат» (design, решение 4).
   */
  static async refundTakenIn(tx: Tx, v: { serviceId: string; fqdn: string }): Promise<number> {
    const [svc] = await tx.select().from(services).where(eq(services.id, v.serviceId)).for('update');
    if (!svc) throw new NotFoundError('service');
    const now = new Date();
    if (svc.status === 'pending') assertServiceTransition('pending', 'provisioning');
    assertServiceTransition(svc.status === 'pending' ? 'provisioning' : svc.status, 'failed');
    await tx.update(services).set({ status: 'failed', updatedAt: now }).where(eq(services.id, svc.id));
    const [item] = await tx.select({ price: orderItems.price, orderId: orderItems.orderId }).from(orderItems).where(eq(orderItems.serviceId, svc.id));
    const amount = item?.price ?? 0;
    if (amount > 0) {
      const [inv] = item ? await tx.select({ id: invoices.id }).from(invoices).where(and(eq(invoices.orderId, item.orderId), eq(invoices.kind, 'order'))) : [];
      await tx.insert(ledgerEntries).values({ accountId: svc.accountId, amount, reason: 'refund', invoiceId: inv?.id ?? null });
      await tx.update(accounts).set({ balanceCache: sql`${accounts.balanceCache} + ${amount}` }).where(eq(accounts.id, svc.accountId));
    }
    await OutboxRepository.enqueue(tx, 'domain-registration-failed', svc.id, { serviceId: svc.id, fqdn: displayFqdn(v.fqdn), amount });
    if (item) await DomainsRepository.refundOrderIfAllFailedIn(tx, item.orderId);
    return amount;
  }

  /** Заказ, все позиции которого вернулись на баланс, уходит в «возврат». */
  private static async refundOrderIfAllFailedIn(tx: Tx, orderId: string) {
    const rows = await tx.select({ status: services.status }).from(orderItems).leftJoin(services, eq(services.id, orderItems.serviceId)).where(eq(orderItems.orderId, orderId));
    if (!rows.length || rows.some((r) => r.status !== 'failed')) return;
    const [order] = await tx.select({ status: orders.status }).from(orders).where(eq(orders.id, orderId)).for('update');
    if (!order || order.status === 'refunded') return;
    assertOrderTransition(order.status, 'refunded');
    await tx.update(orders).set({ status: 'refunded', updatedAt: new Date() }).where(eq(orders.id, orderId));
  }

  // ---------------------------------------------------------------- кабинет

  async listForAccount(accountId: string, now = new Date()): Promise<DomainItem[]> {
    const rows = await this.baseQuery().where(eq(domains.accountId, accountId)).orderBy(desc(domains.createdAt));
    return this.withInvoices(rows, now);
  }

  async getForAccount(accountId: string, id: string, now = new Date()): Promise<DomainItem> {
    const [row] = await this.baseQuery().where(and(eq(domains.id, id), eq(domains.accountId, accountId)));
    if (!row) throw new NotFoundError('domain');
    return (await this.withInvoices([row], now))[0]!;
  }

  async setAutoRenew(accountId: string, id: string, on: boolean, actorId: string): Promise<void> {
    const d = await this.getForAccount(accountId, id);
    await this.db.transaction(async (tx) => {
      await tx.update(services).set({ autoRenew: on ? 'on' : 'off', updatedAt: new Date() }).where(eq(services.id, d.serviceId));
      await tx.insert(auditLog).values({ actorId, action: 'domain.auto_renew.set', entity: 'domain', entityId: id, meta: { on } });
    });
  }

  /**
   * Свои серверы имён (hosts) или DNS AYON (null): задача «Сменить серверы имён» и пересборка зоны (spec domains → Custom nameservers).
   * Записи при этом не удаляются — при возврате на DNS AYON они снова публикуются.
   */
  async setNameservers(accountId: string, id: string, hosts: string[] | null, actorId: string, now = new Date()): Promise<string[]> {
    const d = await this.getForAccount(accountId, id, now);
    if (!canEditDns(d.status)) throw new AppError('dns_not_ready', 'domain is not registered', 409);
    let ns: string[] = [...AYON_NAMESERVERS];
    if (hosts) {
      const v = validateNameservers(hosts);
      if (!v.ok) throw new AppError('dns_nameservers_invalid', 'invalid nameservers', 400, { fields: { hosts: 'dns_nameservers_invalid' } });
      ns = v.hosts;
    }
    await this.db.transaction(async (tx) => {
      await tx.update(domains).set({ nameservers: ns, updatedAt: now }).where(eq(domains.id, id));
      const [task] = await tx.insert(provisioningTasks).values({ serviceId: d.serviceId, action: 'set_nameservers', dueAt: provisioningDueAt(now) }).returning({ id: provisioningTasks.id });
      await OutboxRepository.enqueue(tx, 'provisioning-task-created', task!.id, { serviceId: d.serviceId });
      await OutboxRepository.enqueue(tx, 'dns-changed', id);
      await tx.insert(auditLog).values({ actorId, action: 'domain.nameservers.set', entity: 'domain', entityId: id, meta: { nameservers: ns } });
    });
    return ns;
  }

  /**
   * «Продлить»: счёт на продление текущего срока; уже открытый — тот же; баланса хватает — сразу оплачен (spec domains → Manual renewal).
   */
  async requestRenewal(accountId: string, id: string, now = new Date()): Promise<{ invoiceId: string; paidFromBalance: boolean }> {
    const d = await this.getForAccount(accountId, id, now);
    if (!canRenewDomain(d.status)) throw new AppError('domain_not_renewable', 'domain cannot be renewed', 409);
    return this.db.transaction(async (tx) => DomainsRepository.renewalInvoiceIn(tx, d.serviceId, now));
  }

  /**
   * Счёт продления на текущий срок (period_end = дата окончания). Повторный вызов отдаёт уже выставленный счёт:
   * один срок — один счёт. Оплаченный счёт закрывает BillingRepository.settleInvoice — он и создаёт задачу продления.
   */
  static async renewalInvoiceIn(tx: Tx, serviceId: string, now: Date): Promise<{ invoiceId: string; paidFromBalance: boolean; created: boolean }> {
    const [row] = await tx.select({ svc: services, domain: domains }).from(services).innerJoin(domains, eq(domains.serviceId, services.id))
      .where(eq(services.id, serviceId)).for('update');
    if (!row || !row.domain.expiresAt) throw new AppError('domain_not_renewable', 'domain cannot be renewed', 409);
    const [existing] = await tx.select({ id: invoices.id, status: invoices.status }).from(invoices)
      .where(and(eq(invoices.serviceId, serviceId), eq(invoices.kind, 'renewal'), eq(invoices.periodEnd, row.domain.expiresAt), inArray(invoices.status, ['open', 'paid'])));
    if (existing) return { invoiceId: existing.id, paidFromBalance: false, created: false };
    const [account] = await tx.select().from(accounts).where(eq(accounts.id, row.svc.accountId));
    if (!account) throw new NotFoundError('account');
    const total = row.svc.renewPrice;
    if (!total || total <= 0) throw new AppError('domain_not_renewable', 'no renewal price', 409);
    const [invoice] = await tx.insert(invoices).values({
      accountId: account.id, serviceId, kind: 'renewal', total, dueAt: invoiceDueAt(now), periodEnd: row.domain.expiresAt, createdAt: now,
      billingSnapshot: { kind: account.kind, name: account.name, taxId: account.taxId, legalAddress: account.legalAddress },
    }).returning({ id: invoices.id });
    await OutboxRepository.enqueue(tx, 'invoice-created', invoice!.id, { invoiceId: invoice!.id });
    const paidFromBalance = await BillingRepository.settleInvoice(tx, invoice!.id);
    return { invoiceId: invoice!.id, paidFromBalance, created: true };
  }

  /** Счёт продления оплачен (зовёт BillingRepository.settleInvoice): задача «Продлить в реестре». */
  static async renewalPaidIn(tx: Tx, serviceId: string, now: Date): Promise<void> {
    const [svc] = await tx.select({ id: services.id, kind: services.kind }).from(services).where(eq(services.id, serviceId));
    if (!svc || svc.kind !== 'domain') return;
    const [task] = await tx.insert(provisioningTasks).values({ serviceId, action: 'renew_domain', dueAt: provisioningDueAt(now) }).returning({ id: provisioningTasks.id });
    await OutboxRepository.enqueue(tx, 'provisioning-task-created', task!.id, { serviceId });
  }

  // ---------------------------------------------------------------- выдача

  /** Что нужно регистратору для задачи: имя, NS и (для регистрации) контакт. Контакт расшифровывается только здесь. */
  async registrarInput(serviceId: string): Promise<{ fqdn: string; nameservers: string[]; expiresAt: Date | null; contact: RegistrantContact }> {
    const [d] = await this.db.select().from(domains).where(eq(domains.serviceId, serviceId));
    if (!d) throw new NotFoundError('domain');
    return { fqdn: d.fqdn, nameservers: d.nameservers, expiresAt: d.expiresAt, contact: JSON.parse(this.crypto.decrypt(d.registrantContactEncrypted)) as RegistrantContact };
  }

  /** Данные владельца для сотрудника в задаче регистрации; каждый показ — в аудит. */
  async registrantForTask(taskId: string, actorId: string): Promise<{ fqdn: string; contact: RegistrantContact }> {
    const [row] = await this.db.select({ domain: domains }).from(provisioningTasks)
      .innerJoin(domains, eq(domains.serviceId, provisioningTasks.serviceId)).where(eq(provisioningTasks.id, taskId));
    if (!row) throw new NotFoundError('domain task');
    await this.db.insert(auditLog).values({ actorId, action: 'domain.registrant.viewed', entity: 'domain', entityId: row.domain.id, meta: { taskId } });
    return { fqdn: displayFqdn(row.domain.fqdn), contact: JSON.parse(this.crypto.decrypt(row.domain.registrantContactEncrypted)) as RegistrantContact };
  }

  /** Сведения о задачах по доменам для «Очереди выдачи». */
  async taskInfo(tasks: { id: string; action: string; serviceId: string }[]): Promise<Map<string, DomainTaskInfo>> {
    const domainTasks = tasks.filter((t) => TASK_KIND[t.action]);
    if (!domainTasks.length) return new Map();
    const rows = await this.db.select().from(domains).where(inArray(domains.serviceId, domainTasks.map((t) => t.serviceId)));
    const byService = new Map(rows.map((r) => [r.serviceId, r]));
    const renewals = await this.db.select({ serviceId: invoices.serviceId, number: invoices.number, total: invoices.total }).from(invoices)
      .where(and(inArray(invoices.serviceId, domainTasks.map((t) => t.serviceId)), eq(invoices.kind, 'renewal'), eq(invoices.status, 'paid')))
      .orderBy(desc(invoices.createdAt));
    const items = await this.db.select({ serviceId: orderItems.serviceId, price: orderItems.price }).from(orderItems)
      .where(inArray(orderItems.serviceId, domainTasks.map((t) => t.serviceId)));
    const out = new Map<string, DomainTaskInfo>();
    for (const t of domainTasks) {
      const d = byService.get(t.serviceId);
      if (!d) continue;
      const kind = TASK_KIND[t.action]!;
      const renewal = kind === 'renew' ? renewals.find((r) => r.serviceId === t.serviceId) : undefined;
      out.set(t.id, {
        kind, domainId: d.id, fqdn: displayFqdn(d.fqdn), expiresAt: d.expiresAt, nameservers: d.nameservers,
        invoiceNumber: renewal?.number ?? null,
        price: kind === 'register' ? items.find((i) => i.serviceId === t.serviceId)?.price ?? null : renewal?.total ?? null,
      });
    }
    return out;
  }

  /**
   * Сотрудник (или EPP на этапе 2) закрыл задачу по домену (spec service-provisioning → Completing a domain task).
   * Повторное закрытие — 409 task_already_done; дата окончания — позже текущей.
   */
  async completeTask(v: CompleteDomainTaskInput, now = new Date()): Promise<{ domainId: string; status: DomainStatus }> {
    return this.db.transaction(async (tx) => {
      const [task] = await tx.select().from(provisioningTasks).where(eq(provisioningTasks.id, v.taskId)).for('update');
      if (!task || !TASK_KIND[task.action]) throw new NotFoundError('domain task');
      if (task.state === 'done') throw new AppError('task_already_done', 'task is already done', 409);
      const kind = TASK_KIND[task.action]!;
      const allowed = { register: ['registered', 'taken'], renew: ['renewed'], nameservers: ['ns_set'] }[kind];
      if (!allowed.includes(v.outcome)) throw new AppError('validation_failed', 'outcome does not match task', 400, { fields: { outcome: 'field_invalid' } });
      const [svc] = await tx.select().from(services).where(eq(services.id, task.serviceId)).for('update');
      const [d] = await tx.select().from(domains).where(eq(domains.serviceId, task.serviceId)).for('update');
      if (!svc || !d) throw new NotFoundError('domain');

      if (v.outcome === 'registered' || v.outcome === 'renewed') {
        const next = v.expiresAt;
        if (!next || !isValidNewExpiry(next, d.expiresAt, now)) {
          throw new AppError('domain_expiry_invalid', 'expiry must be later than the current one', 400, { fields: { expiresAt: 'domain_expiry_invalid' } });
        }
        if (v.outcome === 'registered') {
          if (svc.status === 'pending') assertServiceTransition('pending', 'provisioning');
          assertServiceTransition(svc.status === 'pending' ? 'provisioning' : svc.status, 'active');
        }
        await tx.update(services).set({ status: 'active', paidUntil: next, updatedAt: now }).where(eq(services.id, svc.id));
        await tx.update(domains).set({ expiresAt: next, remindedAtDays: null, updatedAt: now }).where(eq(domains.id, d.id));
        await tx.insert(auditLog).values({ actorId: v.actorId, action: 'domain.expiry.set', entity: 'domain', entityId: d.id, meta: { from: d.expiresAt?.toISOString() ?? null, to: next.toISOString(), taskId: task.id } });
        if (v.outcome === 'registered') await OutboxRepository.enqueue(tx, 'dns-changed', d.id);
      } else if (v.outcome === 'taken') {
        await tx.update(domains).set({ fqdn: deletedFqdn(d.fqdn, d.id), updatedAt: now }).where(eq(domains.id, d.id));
        await DomainsRepository.refundTakenIn(tx, { serviceId: svc.id, fqdn: d.fqdn });
        await tx.insert(auditLog).values({ actorId: v.actorId, action: 'domain.registration.taken', entity: 'domain', entityId: d.id, meta: { taskId: task.id } });
      } else {
        await tx.insert(auditLog).values({ actorId: v.actorId, action: 'domain.nameservers.done', entity: 'domain', entityId: d.id, meta: { taskId: task.id, nameservers: d.nameservers } });
      }
      await tx.update(provisioningTasks).set({
        state: 'done', assigneeId: v.actorId, lastError: v.outcome === 'taken' ? 'domain_taken' : null, updatedAt: now,
      }).where(eq(provisioningTasks.id, task.id));
      const [after] = await tx.select({ status: services.status }).from(services).where(eq(services.id, svc.id));
      const exp = v.outcome === 'registered' || v.outcome === 'renewed' ? v.expiresAt! : d.expiresAt;
      return { domainId: d.id, status: domainStatus({ serviceStatus: after!.status, expiresAt: exp }, now) };
    });
  }

  /** Сотрудник отметил истёкший домен «Удалён из реестра»: имя освобождается, зона удаляется. */
  async markDeleted(id: string, actorId: string, now = new Date()): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx.select({ svc: services, domain: domains }).from(domains).innerJoin(services, eq(services.id, domains.serviceId))
        .where(eq(domains.id, id)).for('update');
      if (!row) throw new NotFoundError('domain');
      if (domainStatus({ serviceStatus: row.svc.status, expiresAt: row.domain.expiresAt }, now) !== 'expired') {
        throw new AppError('domain_not_expired', 'only an expired domain can be deleted', 409);
      }
      assertServiceTransition(row.svc.status, 'terminated');
      await tx.update(services).set({ status: 'terminated', autoRenew: 'off', updatedAt: now }).where(eq(services.id, row.svc.id));
      await tx.update(domains).set({ fqdn: deletedFqdn(row.domain.fqdn, id), updatedAt: now }).where(eq(domains.id, id));
      await OutboxRepository.enqueue(tx, 'dns-changed', id, { fqdn: row.domain.fqdn });
      await tx.insert(auditLog).values({ actorId, action: 'domain.deleted', entity: 'domain', entityId: id });
    });
  }

  /** Текущее состояние зоны для синхронизации с DNS (обработчик dns-changed). */
  async zoneState(id: string, now = new Date()): Promise<ZoneState | null> {
    const [row] = await this.db.select({ svc: services, domain: domains }).from(domains).innerJoin(services, eq(services.id, domains.serviceId)).where(eq(domains.id, id));
    if (!row) return null;
    const status = domainStatus({ serviceStatus: row.svc.status, expiresAt: row.domain.expiresAt }, now);
    const remove = !canEditDns(status) || !usesAyonNameservers(row.domain.nameservers) || isDeletedFqdn(row.domain.fqdn);
    const records = remove ? [] : await this.db.select().from(dnsRecords).where(eq(dnsRecords.domainId, id)).orderBy(asc(dnsRecords.createdAt));
    return {
      fqdn: displayFqdn(row.domain.fqdn), nameservers: row.domain.nameservers, remove,
      records: records.map((r) => ({ type: r.type, name: r.name, value: r.value, ttl: Number(r.ttl), priority: r.priority === null ? null : Number(r.priority) })),
    };
  }

  /** Истёкшие домены для админки (кнопка «Удалён из реестра»): имя, клиент, дата окончания. */
  async listExpired(now = new Date()): Promise<ExpiredDomain[]> {
    const rows = await this.db.select({ id: domains.id, fqdn: domains.fqdn, expiresAt: domains.expiresAt, accountName: accounts.name })
      .from(domains).innerJoin(services, eq(services.id, domains.serviceId)).innerJoin(accounts, eq(accounts.id, services.accountId))
      .where(and(eq(services.status, 'active'), lte(domains.expiresAt, now))).orderBy(asc(domains.expiresAt));
    return rows.map((r) => ({ id: r.id, fqdn: displayFqdn(r.fqdn), accountName: r.accountName, expiresAt: r.expiresAt! }));
  }

  // ---------------------------------------------------------------- продления

  /**
   * Ежечасная проверка (design, решение 9): автопродление за 14 дней (счёт продления, оплата с баланса) и напоминания
   * за 30/14/3 дня. Каждый домен — в своей транзакции с FOR UPDATE SKIP LOCKED: несколько копий и повторы не дают дублей.
   */
  async processRenewals(now = new Date()): Promise<RenewalRun> {
    const run: RenewalRun = { reminders: 0, autoRenewed: 0, invoices: 0 };
    const horizon = new Date(now.getTime() + 30 * DAY_MS);
    const candidates = await this.db.select({ id: domains.id }).from(domains).innerJoin(services, eq(services.id, domains.serviceId))
      .where(and(eq(services.status, 'active'), gt(domains.expiresAt, now), lte(domains.expiresAt, horizon)));
    for (const c of candidates) {
      await this.db.transaction(async (tx) => {
        const [row] = await tx.select({ domain: domains, svc: services }).from(domains).innerJoin(services, eq(services.id, domains.serviceId))
          .where(eq(domains.id, c.id)).for('update', { of: domains, skipLocked: true });
        if (!row || !row.domain.expiresAt || row.svc.status !== 'active') return;
        const days = daysUntil(row.domain.expiresAt, now);
        const renewal = async () => (await tx.select({ id: invoices.id, status: invoices.status }).from(invoices)
          .where(and(eq(invoices.serviceId, row.svc.id), eq(invoices.kind, 'renewal'), eq(invoices.periodEnd, row.domain.expiresAt!), inArray(invoices.status, ['open', 'paid']))))[0];
        let inv = await renewal();
        if (!inv && row.svc.autoRenew === 'on' && isAutoRenewDue(days)) {
          const r = await DomainsRepository.renewalInvoiceIn(tx, row.svc.id, now);
          if (r.created) run.invoices++;
          if (r.paidFromBalance) {
            run.autoRenewed++;
            await OutboxRepository.enqueue(tx, 'domain-renewing', row.domain.id, { domainId: row.domain.id, fqdn: displayFqdn(row.domain.fqdn), amount: row.svc.renewPrice ?? 0 });
          }
          inv = await renewal();
        }
        if (inv?.status === 'paid') return;
        const t = reminderToSend(days, row.domain.remindedAtDays);
        if (t === null) return;
        await tx.update(domains).set({ remindedAtDays: t }).where(eq(domains.id, row.domain.id));
        await OutboxRepository.enqueue(tx, 'domain-expiring', row.domain.id, { domainId: row.domain.id, days: t, invoiceId: inv?.id ?? null });
        run.reminders++;
      });
    }
    return run;
  }

  // ---------------------------------------------------------------- внутреннее

  private baseQuery() {
    return this.db.select({
      id: domains.id, serviceId: domains.serviceId, fqdn: domains.fqdn, nameservers: domains.nameservers, expiresAt: domains.expiresAt, createdAt: domains.createdAt,
      serviceStatus: services.status, autoRenew: services.autoRenew, renewPrice: services.renewPrice,
    }).from(domains).innerJoin(services, eq(services.id, domains.serviceId));
  }

  private async withInvoices(rows: Awaited<ReturnType<ReturnType<DomainsRepository['baseQuery']>['where']>>, now: Date): Promise<DomainItem[]> {
    const serviceIds = rows.map((r) => r.serviceId);
    const open = serviceIds.length
      ? await this.db.select({ id: invoices.id, serviceId: invoices.serviceId, periodEnd: invoices.periodEnd }).from(invoices)
        .where(and(inArray(invoices.serviceId, serviceIds), eq(invoices.kind, 'renewal'), eq(invoices.status, 'open')))
      : [];
    return rows.map((r) => ({
      id: r.id, serviceId: r.serviceId, fqdn: displayFqdn(r.fqdn),
      status: domainStatus({ serviceStatus: r.serviceStatus, expiresAt: r.expiresAt }, now),
      expiresAt: r.expiresAt, nameservers: r.nameservers, usesAyonDns: usesAyonNameservers(r.nameservers),
      autoRenew: r.autoRenew === 'on', renewPrice: r.renewPrice, createdAt: r.createdAt,
      openRenewalInvoiceId: open.find((i) => i.serviceId === r.serviceId && r.expiresAt && i.periodEnd?.getTime() === r.expiresAt.getTime())?.id ?? null,
    }));
  }
}
