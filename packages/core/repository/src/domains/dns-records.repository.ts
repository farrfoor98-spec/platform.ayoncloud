import { and, asc, eq } from 'drizzle-orm';
import { type Db, type Tx, auditLog, dnsRecords, domains, services } from '@ayon/db';
import { AppError, NotFoundError } from '@ayon/lib-errors';
import { canEditDns, domainStatus, usesAyonNameservers, validateRecord } from '@ayon/domain';
import { OutboxRepository } from '../outbox';
import type { DnsRecordItem, DnsRecordWrite } from './domains.types';

/** Поле формы, к которому относится причина отказа: текст показывается у него. */
const FIELD_OF: Record<string, string> = {
  name: 'name', value: 'value', ipv4: 'value', ipv6: 'value', hostname: 'value', cname_root: 'name', cname_conflict: 'name', mx_priority: 'priority', txt_length: 'value', ttl: 'ttl',
};

/**
 * DNS-записи домена (change add-domain-ordering, spec domains → DNS records). Источник правды — база;
 * каждое изменение в той же транзакции ставит событие dns-changed, по нему диспетчер выдачи пересобирает зону.
 * Изменения одного домена идут по очереди (FOR UPDATE на домене): проверка соседства CNAME не гоняется.
 */
export class DnsRecordsRepository {
  constructor(private readonly db: Db) {}

  async list(accountId: string, domainId: string): Promise<DnsRecordItem[]> {
    await this.domainFor(this.db, accountId, domainId, false);
    const rows = await this.db.select().from(dnsRecords).where(eq(dnsRecords.domainId, domainId)).orderBy(asc(dnsRecords.createdAt));
    return rows.map(toItem);
  }

  async add(accountId: string, domainId: string, input: DnsRecordWrite, actorId: string): Promise<DnsRecordItem> {
    return this.db.transaction(async (tx) => {
      await this.domainFor(tx, accountId, domainId, true);
      const record = await this.validate(tx, domainId, input);
      const [row] = await tx.insert(dnsRecords).values({ domainId, ...record, ttl: String(record.ttl), priority: record.priority === null ? null : String(record.priority) }).returning();
      await this.changed(tx, domainId, actorId, 'dns.record.added', row!.id);
      return toItem(row!);
    });
  }

  async update(accountId: string, domainId: string, recordId: string, input: DnsRecordWrite, actorId: string): Promise<DnsRecordItem> {
    return this.db.transaction(async (tx) => {
      await this.domainFor(tx, accountId, domainId, true);
      const [cur] = await tx.select({ id: dnsRecords.id }).from(dnsRecords).where(and(eq(dnsRecords.id, recordId), eq(dnsRecords.domainId, domainId)));
      if (!cur) throw new NotFoundError('dns record');
      const record = await this.validate(tx, domainId, input, recordId);
      const [row] = await tx.update(dnsRecords).set({ ...record, ttl: String(record.ttl), priority: record.priority === null ? null : String(record.priority), updatedAt: new Date() })
        .where(eq(dnsRecords.id, recordId)).returning();
      await this.changed(tx, domainId, actorId, 'dns.record.updated', recordId);
      return toItem(row!);
    });
  }

  async remove(accountId: string, domainId: string, recordId: string, actorId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await this.domainFor(tx, accountId, domainId, true);
      const rows = await tx.delete(dnsRecords).where(and(eq(dnsRecords.id, recordId), eq(dnsRecords.domainId, domainId))).returning({ id: dnsRecords.id });
      if (!rows.length) throw new NotFoundError('dns record');
      await this.changed(tx, domainId, actorId, 'dns.record.deleted', recordId);
    });
  }

  /** Домен аккаунта; записи доступны только у зарегистрированного домена на серверах имён AYON. */
  private async domainFor(tx: Tx | Db, accountId: string, domainId: string, lock: boolean) {
    const q = tx.select({ id: domains.id, nameservers: domains.nameservers, expiresAt: domains.expiresAt, serviceStatus: services.status })
      .from(domains).innerJoin(services, eq(services.id, domains.serviceId))
      .where(and(eq(domains.id, domainId), eq(domains.accountId, accountId)));
    const [d] = lock ? await q.for('update', { of: domains }) : await q;
    if (!d) throw new NotFoundError('domain');
    if (!canEditDns(domainStatus({ serviceStatus: d.serviceStatus, expiresAt: d.expiresAt }, new Date()))) throw new AppError('dns_not_ready', 'domain is not registered', 409);
    if (!usesAyonNameservers(d.nameservers)) throw new AppError('dns_external_ns', 'domain uses external nameservers', 409);
    return d;
  }

  private async validate(tx: Tx, domainId: string, input: DnsRecordWrite, selfId?: string) {
    const existing = await tx.select({ id: dnsRecords.id, type: dnsRecords.type, name: dnsRecords.name }).from(dnsRecords).where(eq(dnsRecords.domainId, domainId));
    const v = validateRecord({ ...input, priority: input.priority ?? null }, existing, selfId);
    if (!v.ok) throw new AppError('dns_record_invalid', 'invalid dns record', 400, { reason: v.reason, fields: { [FIELD_OF[v.reason] ?? 'value']: v.reason } });
    return v.record;
  }

  private async changed(tx: Tx, domainId: string, actorId: string, action: string, recordId: string) {
    await OutboxRepository.enqueue(tx, 'dns-changed', domainId);
    await tx.insert(auditLog).values({ actorId, action, entity: 'domain', entityId: domainId, meta: { recordId } });
  }
}

function toItem(r: typeof dnsRecords.$inferSelect): DnsRecordItem {
  return { id: r.id, type: r.type, name: r.name, value: r.value, ttl: Number(r.ttl), priority: r.priority === null ? null : Number(r.priority) };
}
