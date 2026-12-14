import { and, desc, eq, ilike, inArray, ne, or, sql, type SQL } from 'drizzle-orm';
import { type Db, accountMembers, accounts, auditLog, domains, invoices, ledgerEntries, services, tickets, users } from '@ayon/db';
import type { FieldCrypto } from '@ayon/lib-field-crypto';
import { AppError } from '@ayon/lib-errors';
import { type BankDetails, canRevealContacts, canSeeBankDetails, formatPhone, invoiceLabel, maskPhoneForStaff, normalizeEmail, normalizePhone, restrictReason } from '@ayon/domain';
import { CLIENT_AUDIT_ACTIONS, CLIENT_AUDIT_LIMIT, CLIENT_SEARCH_LIMIT, type AccountKind } from '@ayon/types';
import type { ClientActor, ClientAuditEntry, ClientCard, ClientListItem, ClientRestriction } from './clients.types';

const notFound = () => new AppError('client_not_found', 'client not found', 404);
const forbidden = () => new AppError('forbidden', 'forbidden', 403);

/**
 * Клиенты в панели сотрудников (change add-admin-clients, spec admin-clients).
 * Единица — аккаунт. Телефон наружу уходит только с маской; полный номер и реквизиты — revealPhone/revealBank,
 * каждый показ пишется в audit_log в той же транзакции.
 */
export class ClientsRepository {
  constructor(private readonly db: Db, private readonly crypto: FieldCrypto) {}

  /**
   * Поиск: телефон в любом написании → слепой индекс; «@» → точная почта; 9–12 цифр → точный ИНН (не нашлось — как текст);
   * иначе часть ФИО участника или названия аккаунта (ILIKE, trgm-индексы). Пустой запрос — последние аккаунты. Не больше 50.
   */
  async search(q: string): Promise<ClientListItem[]> {
    const text = q.trim();
    const byMember = (cond: SQL) => inArray(accounts.id, this.db.select({ id: accountMembers.accountId }).from(accountMembers).innerJoin(users, eq(users.id, accountMembers.userId)).where(cond));
    // 9 цифр без кода страны («90 123 45 67») — тоже таджикский номер; 9 цифр могут быть и ИНН — ищем оба.
    const digits = text.replace(/[\s()\-]/g, '');
    const phone = normalizePhone(text) ?? (/^\d{9}$/.test(digits) ? `+992${digits}` : null);
    const tin = /^\d{9,12}$/.test(text) ? text : null;
    let where: SQL | undefined;
    if (phone || tin) {
      const conds = [phone ? byMember(eq(users.phoneHash, this.crypto.blindIndex(phone))) : undefined, tin ? eq(accounts.taxId, tin) : undefined].filter((c): c is SQL => !!c);
      const ids = await this.ids(or(...conds));
      if (ids.length || !tin) return this.list(ids);
      where = this.byName(text, byMember);
    } else if (text.includes('@')) where = byMember(eq(users.email, normalizeEmail(text)));
    else if (text) where = this.byName(text, byMember);
    return this.list(await this.ids(where));
  }

  private byName(text: string, byMember: (c: SQL) => SQL): SQL {
    const like = `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    return or(ilike(accounts.name, like), byMember(ilike(users.fullName, like)))!;
  }

  private async ids(where: SQL | undefined): Promise<string[]> {
    const rows = await this.db.select({ id: accounts.id }).from(accounts).where(where).orderBy(desc(accounts.createdAt)).limit(CLIENT_SEARCH_LIMIT);
    return rows.map((r) => r.id);
  }

  /** Строки списка с агрегатами одним запросом: услуги без terminated, оплачено за 12 месяцев (платежи − возвраты), долг по открытым счетам. */
  private async list(ids: string[]): Promise<ClientListItem[]> {
    if (!ids.length) return [];
    const rows = await this.db.select({
      id: accounts.id, kind: accounts.kind, name: accounts.name, taxId: accounts.taxId, reviewStatus: accounts.reviewStatus,
      balance: accounts.balanceCache, blockedAt: accounts.blockedAt, createdAt: accounts.createdAt,
      services: sql<number>`(SELECT count(*)::int FROM ${services} s WHERE s.account_id = "accounts"."id" AND s.status <> 'terminated')`,
      paidYear: sql<number>`(SELECT coalesce(sum(l.amount), 0)::int FROM ${ledgerEntries} l WHERE l.account_id = "accounts"."id" AND l.reason IN ('payment', 'refund') AND l.created_at >= now() - interval '12 months')`,
      debt: sql<number>`(SELECT coalesce(sum(i.total), 0)::int FROM ${invoices} i WHERE i.account_id = "accounts"."id" AND i.status = 'open')`,
    }).from(accounts).where(inArray(accounts.id, ids)).orderBy(desc(accounts.createdAt));
    return rows.map((r) => ({
      id: r.id, kind: r.kind as AccountKind, name: r.name, taxId: r.taxId, reviewStatus: r.reviewStatus,
      services: r.services, paidYear: r.paidYear, balance: r.balance, debt: r.debt, restricted: !!r.blockedAt,
    }));
  }

  /** Карточка аккаунта. Телефон участников — с маской всем ролям; hasBankDetails — только бухгалтеру и администратору. */
  async card(id: string, actor: ClientActor): Promise<ClientCard> {
    const [base] = await this.list([id]);
    if (!base) throw notFound();
    const [a] = await this.db.select({ legalAddress: accounts.legalAddress, bank: accounts.bankDetailsEncrypted, blockedAt: accounts.blockedAt, blockedReason: accounts.blockedReason, blockedBy: users.fullName })
      .from(accounts).leftJoin(users, eq(users.id, accounts.blockedBy)).where(eq(accounts.id, id)).limit(1);
    const members = await this.db.select({
      id: users.id, fullName: users.fullName, email: users.email, phone: users.phoneEncrypted, memberRole: accountMembers.role,
      totpEnabledAt: users.totpEnabledAt, blockedAt: users.blockedAt,
    }).from(accountMembers).innerJoin(users, eq(users.id, accountMembers.userId)).where(eq(accountMembers.accountId, id)).orderBy(users.fullName);
    const serviceList = await this.db.select({ id: services.id, kind: services.kind, name: services.name, status: services.status, createdAt: services.createdAt })
      .from(services).where(and(eq(services.accountId, id), ne(services.status, 'terminated'))).orderBy(desc(services.createdAt));
    const invoiceList = await this.db.select({ id: invoices.id, number: invoices.number, kind: invoices.kind, status: invoices.status, total: invoices.total, createdAt: invoices.createdAt })
      .from(invoices).where(eq(invoices.accountId, id)).orderBy(desc(invoices.createdAt));
    const ticketList = await this.db.select({ number: tickets.number, subject: tickets.subject, status: tickets.status, updatedAt: tickets.updatedAt })
      .from(tickets).where(eq(tickets.accountId, id)).orderBy(desc(tickets.updatedAt));
    const restriction: ClientRestriction | null = a.blockedAt ? { reason: a.blockedReason ?? '', at: a.blockedAt, by: a.blockedBy } : null;
    return {
      ...base, legalAddress: a.legalAddress, restriction,
      hasBankDetails: canSeeBankDetails(actor.role) ? !!a.bank : null,
      members: members.map((m) => ({
        id: m.id, fullName: m.fullName, email: m.email, memberRole: m.memberRole,
        phoneMasked: m.phone ? maskPhoneForStaff(this.crypto.decrypt(m.phone)) : null,
        totpEnabled: !!m.totpEnabledAt, blocked: !!m.blockedAt,
      })),
      serviceList, invoices: invoiceList.map((i) => ({ ...i, label: invoiceLabel(i.number, i.createdAt) })), tickets: ticketList,
    };
  }

  /**
   * Журнал по аккаунту: записи об аккаунте, его участниках, услугах, доменах и счетах. Последние 50, новые сверху.
   * meta (адреса IP входа и т. п.) наружу не отдаётся.
   */
  async audit(id: string): Promise<ClientAuditEntry[]> {
    await this.mustExist(id);
    const memberIds = this.db.select({ id: sql<string>`${accountMembers.userId}::text` }).from(accountMembers).where(eq(accountMembers.accountId, id));
    const serviceIds = this.db.select({ id: sql<string>`${services.id}::text` }).from(services).where(eq(services.accountId, id));
    const domainIds = this.db.select({ id: sql<string>`${domains.id}::text` }).from(domains).innerJoin(services, eq(services.id, domains.serviceId)).where(eq(services.accountId, id));
    const invoiceIds = this.db.select({ id: sql<string>`${invoices.id}::text` }).from(invoices).where(eq(invoices.accountId, id));
    const rows = await this.db.select({ id: auditLog.id, action: auditLog.action, actor: users.fullName, createdAt: auditLog.createdAt })
      .from(auditLog).leftJoin(users, eq(users.id, auditLog.actorId))
      .where(or(
        and(eq(auditLog.entity, 'account'), eq(auditLog.entityId, id)),
        and(eq(auditLog.entity, 'user'), inArray(auditLog.entityId, memberIds)),
        and(eq(auditLog.entity, 'service'), inArray(auditLog.entityId, serviceIds)),
        and(eq(auditLog.entity, 'domain'), inArray(auditLog.entityId, domainIds)),
        and(eq(auditLog.entity, 'invoice'), inArray(auditLog.entityId, invoiceIds)),
      ))
      .orderBy(desc(auditLog.createdAt), desc(auditLog.id)).limit(CLIENT_AUDIT_LIMIT);
    return rows;
  }

  /** Полный телефон участника — бухгалтеру и администратору, с записью «Показ телефона». Инженеру и модератору — 403 без записи. */
  async revealPhone(accountId: string, userId: string, actor: ClientActor): Promise<{ phone: string | null }> {
    if (!canRevealContacts(actor.role)) throw forbidden();
    return this.db.transaction(async (tx) => {
      const [m] = await tx.select({ phone: users.phoneEncrypted }).from(accountMembers).innerJoin(users, eq(users.id, accountMembers.userId))
        .where(and(eq(accountMembers.accountId, accountId), eq(accountMembers.userId, userId))).limit(1);
      if (!m) throw notFound();
      await tx.insert(auditLog).values({ actorId: actor.id, action: CLIENT_AUDIT_ACTIONS.phoneRevealed, entity: 'user', entityId: userId, meta: { accountId } });
      return { phone: m.phone ? formatPhone(this.crypto.decrypt(m.phone)) : null };
    });
  }

  /** Банковские реквизиты компании — бухгалтеру и администратору, с записью «Показ реквизитов». Нет реквизитов — 404. */
  async revealBank(accountId: string, actor: ClientActor): Promise<BankDetails> {
    if (!canSeeBankDetails(actor.role)) throw forbidden();
    return this.db.transaction(async (tx) => {
      const [a] = await tx.select({ bank: accounts.bankDetailsEncrypted }).from(accounts).where(eq(accounts.id, accountId)).limit(1);
      if (!a?.bank) throw notFound();
      await tx.insert(auditLog).values({ actorId: actor.id, action: CLIENT_AUDIT_ACTIONS.bankRevealed, entity: 'account', entityId: accountId });
      return JSON.parse(this.crypto.decrypt(a.bank)) as BankDetails;
    });
  }

  /** Ограничить аккаунт с причиной (3–300 символов). Уже ограниченный — без изменений и без второй записи в журнал. */
  async restrict(accountId: string, reasonInput: string, actorId: string): Promise<void> {
    const reason = restrictReason(reasonInput);
    await this.db.transaction(async (tx) => {
      const [a] = await tx.select({ blockedAt: accounts.blockedAt }).from(accounts).where(eq(accounts.id, accountId)).for('update').limit(1);
      if (!a) throw notFound();
      if (a.blockedAt) return;
      await tx.update(accounts).set({ blockedAt: new Date(), blockedReason: reason, blockedBy: actorId, updatedAt: new Date() }).where(eq(accounts.id, accountId));
      await tx.insert(auditLog).values({ actorId, action: CLIENT_AUDIT_ACTIONS.restricted, entity: 'account', entityId: accountId, meta: { reason } });
    });
  }

  /** Снять ограничение. Не ограниченный — без изменений и без записи. */
  async unrestrict(accountId: string, actorId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [a] = await tx.select({ blockedAt: accounts.blockedAt }).from(accounts).where(eq(accounts.id, accountId)).for('update').limit(1);
      if (!a) throw notFound();
      if (!a.blockedAt) return;
      await tx.update(accounts).set({ blockedAt: null, blockedReason: null, blockedBy: null, updatedAt: new Date() }).where(eq(accounts.id, accountId));
      await tx.insert(auditLog).values({ actorId, action: CLIENT_AUDIT_ACTIONS.unrestricted, entity: 'account', entityId: accountId });
    });
  }

  /** Ограничение аккаунта для проверки @ActiveAccount() и /v1/auth/me. */
  async restriction(accountId: string): Promise<{ blockedAt: Date | null; blockedReason: string | null } | null> {
    const [a] = await this.db.select({ blockedAt: accounts.blockedAt, blockedReason: accounts.blockedReason }).from(accounts).where(eq(accounts.id, accountId)).limit(1);
    return a ?? null;
  }

  private async mustExist(id: string) {
    const [a] = await this.db.select({ id: accounts.id }).from(accounts).where(eq(accounts.id, id)).limit(1);
    if (!a) throw notFound();
  }
}
