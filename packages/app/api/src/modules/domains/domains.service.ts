import { Inject, Injectable } from '@nestjs/common';
import type { Db } from '@ayon/db';
import type { DnsRecordDto, DomainDto, DomainSearchDto } from '@ayon/schema';
import { DnsRecordsRepository, DomainsRepository, type DnsRecordWrite, type DomainItem } from '@ayon/repository';
import { normalizeDomainName } from '@ayon/domain';
import type { FieldCrypto } from '@ayon/lib-field-crypto';
import { AppError, NotFoundError } from '@ayon/lib-errors';
import { DB, FIELD_CRYPTO, PROVIDERS } from '../../composition/tokens';
import type { Providers } from '../../composition/providers';

/** Лимит поиска (design, решение 8): 10 запросов за скользящую минуту на аккаунт, в памяти процесса API. */
export const SEARCH_LIMIT = 10;
const SEARCH_WINDOW_MS = 60_000;

const notFound = () => new NotFoundError('domain');

export function domainDto(d: DomainItem): DomainDto {
  return {
    id: d.id, fqdn: d.fqdn, status: d.status, expiresAt: d.expiresAt?.toISOString() ?? null, nameservers: d.nameservers,
    usesAyonDns: d.usesAyonDns, autoRenew: d.autoRenew, renewPrice: d.renewPrice, openRenewalInvoiceId: d.openRenewalInvoiceId, createdAt: d.createdAt.toISOString(),
  };
}

/**
 * Домены клиента (change add-domain-ordering, spec domains): поиск, «Мои домены», продление, NS и DNS-записи.
 * Чужой домен — 404 (проверка в репозитории). Оформление — в OrdersService, выдача — в ProvisioningService.
 */
@Injectable()
export class DomainsService {
  private readonly domains: DomainsRepository;
  private readonly records: DnsRecordsRepository;
  private readonly searches = new Map<string, number[]>();

  constructor(@Inject(DB) db: Db, @Inject(FIELD_CRYPTO) crypto: FieldCrypto, @Inject(PROVIDERS) private readonly providers: Providers) {
    this.domains = new DomainsRepository(db, crypto);
    this.records = new DnsRecordsRepository(db);
  }

  /** Поиск по всем зонам каталога: занятые у AYON — «Занят» без реестра, остальные спрашиваем у регистратора зоны. */
  async search(accountKey: string, q: string, now = Date.now()): Promise<DomainSearchDto> {
    const label = normalizeDomainName(q);
    this.hit(accountKey, now);
    const zones = await this.domains.zones();
    const fqdns = zones.map((z) => label + z.zone);
    const taken = await this.domains.takenNames(fqdns);
    const ask = new Map<string, string[]>();
    for (const z of zones) {
      const fqdn = label + z.zone;
      if (!taken.has(fqdn)) ask.set(z.provisioner, [...(ask.get(z.provisioner) ?? []), fqdn]);
    }
    const answers: Record<string, boolean | 'unknown'> = {};
    for (const [provider, names] of ask) {
      try {
        Object.assign(answers, await this.providers.registrars.get(provider).checkAvailability(names));
      } catch {
        for (const n of names) answers[n] = 'unknown'; // реестр не ответил — «Проверим вручную»
      }
    }
    return {
      label,
      results: zones.map((z) => {
        const fqdn = label + z.zone;
        const a = taken.has(fqdn) ? false : answers[fqdn] ?? 'unknown';
        const availability = a === true ? 'free' : a === false ? 'taken' : 'unknown';
        return { fqdn, zone: z.zone, availability, price: availability === 'taken' ? null : z.price, planId: z.planId };
      }),
    };
  }

  /** Скользящее окно: 11-й поиск за минуту → 429 domain_search_limited. Ошибочный ввод окно не тратит. */
  private hit(key: string, now: number) {
    const recent = (this.searches.get(key) ?? []).filter((t) => t > now - SEARCH_WINDOW_MS);
    if (recent.length >= SEARCH_LIMIT) {
      this.searches.set(key, recent);
      throw new AppError('domain_search_limited', 'too many searches', 429);
    }
    recent.push(now);
    this.searches.set(key, recent);
    if (this.searches.size > 10_000) for (const [k, v] of this.searches) if (!v.some((t) => t > now - SEARCH_WINDOW_MS)) this.searches.delete(k);
  }

  async list(accountId: string | null): Promise<DomainDto[]> {
    return accountId ? (await this.domains.listForAccount(accountId)).map(domainDto) : [];
  }

  async get(accountId: string | null, id: string): Promise<DomainDto> {
    if (!accountId) throw notFound();
    return domainDto(await this.domains.getForAccount(accountId, id));
  }

  async setAutoRenew(accountId: string | null, id: string, on: boolean, userId: string): Promise<DomainDto> {
    if (!accountId) throw notFound();
    await this.domains.setAutoRenew(accountId, id, on, userId);
    return this.get(accountId, id);
  }

  async renew(accountId: string | null, id: string) {
    if (!accountId) throw notFound();
    return this.domains.requestRenewal(accountId, id);
  }

  async setNameservers(accountId: string | null, id: string, hosts: string[] | null, userId: string) {
    if (!accountId) throw notFound();
    const nameservers = await this.domains.setNameservers(accountId, id, hosts, userId);
    return { nameservers, usesAyonDns: hosts === null };
  }

  // ---- DNS-записи

  async listRecords(accountId: string | null, id: string): Promise<DnsRecordDto[]> {
    if (!accountId) throw notFound();
    return this.records.list(accountId, id);
  }

  async addRecord(accountId: string | null, id: string, body: DnsRecordWrite, userId: string): Promise<DnsRecordDto> {
    if (!accountId) throw notFound();
    return this.records.add(accountId, id, body, userId);
  }

  async updateRecord(accountId: string | null, id: string, recordId: string, body: DnsRecordWrite, userId: string): Promise<DnsRecordDto> {
    if (!accountId) throw notFound();
    return this.records.update(accountId, id, recordId, body, userId);
  }

  async removeRecord(accountId: string | null, id: string, recordId: string, userId: string): Promise<void> {
    if (!accountId) throw notFound();
    await this.records.remove(accountId, id, recordId, userId);
  }

  // ---- сотрудник

  async listExpired() {
    return (await this.domains.listExpired()).map((d) => ({ ...d, expiresAt: d.expiresAt.toISOString() }));
  }

  async markDeleted(id: string, actorId: string): Promise<void> {
    await this.domains.markDeleted(id, actorId);
  }
}
