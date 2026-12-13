import { Inject, Injectable } from '@nestjs/common';
import type { Db } from '@ayon/db';
import type { ProvisioningTaskDto, ServiceDto, ServiceListItemDto } from '@ayon/schema';
import { CredentialsRepository, DomainsRepository, ServicesRepository, type ServiceDetail, type ServiceSummary } from '@ayon/repository';
import type { DomainTaskOutcome, ProvisionResult } from '@ayon/types';
import type { FieldCrypto } from '@ayon/lib-field-crypto';
import { AppError } from '@ayon/lib-errors';
import { DB, FIELD_CRYPTO } from '../../composition/tokens';
import { ProvisioningService } from '../provisioning/provisioning.service';

const iso = (d: Date | null) => (d ? d.toISOString() : null);
const notFound = () => new AppError('service_not_found', 'service not found', 404);

function listItem(s: ServiceSummary): ServiceListItemDto {
  return {
    id: s.id, name: s.name, kind: s.kind, status: s.status, plan: s.plan, region: s.region, ipv4: s.ipv4,
    paidUntil: iso(s.paidUntil), createdAt: s.createdAt.toISOString(), capabilities: s.capabilities as ServiceListItemDto['capabilities'],
    progress: s.progress && { ...s.progress, createdAt: s.progress.createdAt.toISOString(), paidAt: iso(s.progress.paidAt), dueAt: iso(s.progress.dueAt) },
  };
}
const detail = (s: ServiceDetail): ServiceDto => ({ ...listItem(s), osName: s.osName, addons: s.addons, periodMonths: s.periodMonths, renewPrice: s.renewPrice, access: s.access });

/**
 * Услуги клиента и «Очередь выдачи» (change add-manual-provisioning, spec service-provisioning).
 * Выдача — готовый ProvisioningService; пароль — только CredentialsRepository.reveal с аудитом.
 */
@Injectable()
export class ServicesService {
  private readonly services: ServicesRepository;
  private readonly credentials: CredentialsRepository;
  private readonly domains: DomainsRepository;
  constructor(@Inject(DB) db: Db, @Inject(FIELD_CRYPTO) crypto: FieldCrypto, private readonly provisioning: ProvisioningService) {
    this.services = new ServicesRepository(db);
    this.credentials = new CredentialsRepository(db, crypto);
    this.domains = new DomainsRepository(db, crypto);
  }

  async list(accountId: string | null) {
    return accountId ? (await this.services.listForAccount(accountId)).map(listItem) : [];
  }

  async get(accountId: string | null, id: string) {
    if (!accountId) throw notFound();
    return detail(await this.services.getForAccount(accountId, id));
  }

  /** Сначала проверка владельца (чужая — 404), потом расшифровка и аудит. Доступов ещё нет — тоже 404. */
  async reveal(accountId: string | null, userId: string, id: string) {
    if (!accountId) throw notFound();
    await this.services.getForAccount(accountId, id);
    const c = await this.credentials.reveal(id, userId);
    if (!c) throw notFound();
    return c;
  }

  /** Задачи по доменам (add-domain-ordering) получают имя, дату окончания, NS и сумму; данных владельца в очереди нет. */
  async queue(now = new Date()): Promise<ProvisioningTaskDto[]> {
    const tasks = await this.services.listQueue();
    const domains = await this.domains.taskInfo(tasks.filter((t) => t.service.kind === 'domain').map((t) => ({ id: t.id, action: t.action, serviceId: t.service.id })));
    return tasks.map((t) => {
      const d = domains.get(t.id);
      return {
        ...t, dueAt: iso(t.dueAt), overdue: !!t.dueAt && t.dueAt < now, createdAt: t.createdAt.toISOString(),
        domain: d ? { ...d, expiresAt: iso(d.expiresAt) } : null,
      };
    });
  }

  async completeDomain(taskId: string, body: { outcome: DomainTaskOutcome; expiresAt?: string }, actorId: string) {
    return this.provisioning.completeDomain(taskId, body, actorId);
  }

  async registrant(taskId: string, actorId: string) {
    return this.provisioning.registrant(taskId, actorId);
  }

  async complete(taskId: string, body: ProvisionResult, engineerId: string) {
    const s = await this.provisioning.completeByHuman(taskId, body, engineerId);
    return { id: s!.id, status: s!.status, ipv4: s!.ipv4 };
  }
}
