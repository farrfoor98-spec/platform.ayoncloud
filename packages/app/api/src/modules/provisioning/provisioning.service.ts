import { Inject, Injectable } from '@nestjs/common';
import { and, eq, ne } from 'drizzle-orm';
import { ProvisionResult } from '@ayon/types';
import { assertServiceTransition, provisioningDueAt } from '@ayon/domain';
import { type Db, services, plans, provisioningTasks, auditLog } from '@ayon/db';
import { CredentialsRepository, OutboxRepository } from '@ayon/repository';
import type { FieldCrypto } from '@ayon/lib-field-crypto';
import { AppError, NotFoundError } from '@ayon/lib-errors';
import { DB, PROVIDERS, FIELD_CRYPTO } from '../../composition/tokens';
import type { Providers } from '../../composition/providers';


/** Одинаковый путь выдачи для этапов 1 и 2. Вызывается диспетчером и админкой. */
@Injectable()
export class ProvisioningService {
  private readonly credentials: CredentialsRepository;
  constructor(@Inject(DB) private readonly db: Db, @Inject(PROVIDERS) private readonly providers: Providers, @Inject(FIELD_CRYPTO) crypto: FieldCrypto) {
    this.credentials = new CredentialsRepository(db, crypto);
  }

  /** Диспетчер получил событие provisioning-task-created. */
  async runTask(taskId: string) {
    const [task] = await this.db.select().from(provisioningTasks).where(eq(provisioningTasks.id, taskId));
    if (!task || task.state === 'done') return; // повтор события безопасен
    const [svc] = await this.db.select().from(services).where(eq(services.id, task.serviceId));
    const [plan] = await this.db.select().from(plans).where(eq(plans.id, svc.planId));
    if (svc.status === 'pending') {
      assertServiceTransition('pending', 'provisioning');
      await this.db.update(services).set({ status: 'provisioning' }).where(eq(services.id, svc.id));
    }
    const outcome = await this.providers.provisioners.get(svc.provider).create({
      serviceId: svc.id, externalId: svc.externalId, planConfig: plan.providerConfig, regionId: svc.regionId, hostname: svc.name,
    });
    if (outcome.kind === 'done') return this.finish(taskId, outcome.result, null);
    if (outcome.kind === 'waiting_human') {
      // Срок ставит оплата (markPaidIn): 2 часа от оплаты, а не от обработки события.
      // Переход к инженеру и событие для Telegram — в одной транзакции; повтор runTask второго события не даёт (add-notifications).
      await this.db.transaction(async (tx) => {
        const [moved] = await tx.update(provisioningTasks)
          .set({ state: 'waiting_human', dueAt: task.dueAt ?? provisioningDueAt(task.createdAt), lastError: outcome.reason, updatedAt: new Date() })
          .where(and(eq(provisioningTasks.id, taskId), ne(provisioningTasks.state, 'waiting_human')))
          .returning({ id: provisioningTasks.id });
        if (moved) await OutboxRepository.enqueue(tx, 'provisioning-task-waiting', taskId);
      });
      return;
    }
    await this.db.update(provisioningTasks).set({ state: 'failed', lastError: outcome.error }).where(eq(provisioningTasks.id, taskId));
    if (outcome.retryable) throw new Error(outcome.error); // диспетчер повторит событие с задержкой
  }

  /** Инженер нажал «Выдать доступ и уведомить клиента». */
  async completeByHuman(taskId: string, body: unknown, engineerId: string) {
    return this.finish(taskId, ProvisionResult.parse(body), engineerId);
  }

  private async finish(taskId: string, r: ProvisionResult, actorId: string | null) {
    return this.db.transaction(async (tx) => {
      const [task] = await tx.select().from(provisioningTasks).where(eq(provisioningTasks.id, taskId)).for('update');
      if (!task) throw new NotFoundError('provisioning task');
      if (task.state === 'done') throw new AppError('provisioning_task_done', 'provisioning task is already done', 409);
      const [svc] = await tx.select().from(services).where(eq(services.id, task.serviceId)).for('update');
      // Инженер может выдать доступ раньше диспетчера: услуга ещё «ожидает выдачи».
      if (svc.status === 'pending') assertServiceTransition('pending', 'provisioning');
      assertServiceTransition(svc.status === 'pending' ? 'provisioning' : svc.status, 'active');
      const provider = this.providers.provisioners.get(svc.provider);
      const [updated] = await tx.update(services).set({
        status: 'active', ipv4: r.ipv4, externalId: r.externalId ?? svc.externalId, capabilities: provider.capabilities(), updatedAt: new Date(),
      }).where(eq(services.id, svc.id)).returning();
      await this.credentials.save(tx, { serviceId: svc.id, username: r.username, sshPort: r.sshPort, password: r.password, issuedBy: actorId });
      await tx.update(provisioningTasks).set({ state: 'done', assigneeId: actorId, updatedAt: new Date() }).where(eq(provisioningTasks.id, taskId));
      await tx.insert(auditLog).values({ actorId, action: 'service.provisioned', entity: 'service', entityId: svc.id });
      await OutboxRepository.enqueue(tx, 'service-provisioned', svc.id); // письмо «Сервер готов» без пароля
      return updated;
    });
  }
}
