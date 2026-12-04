import type { Provisioner, ServiceRef, ProvisionOutcome } from '@ayon/domain';

/**
 * Этап 1. Любая операция превращается в задачу для инженера в «Очереди выдачи».
 * Инженер вводит IP/логин/пароль — дальше путь тот же, что у автоматического провайдера.
 */
export class ManualProvisioner implements Provisioner {
  readonly id = 'manual';
  capabilities() { return []; }
  private human(action: string): Promise<ProvisionOutcome> {
    return Promise.resolve({ kind: 'waiting_human', reason: `manual:${action}` });
  }
  create(_: ServiceRef) { return this.human('create'); }
  suspend(_: ServiceRef) { return this.human('suspend'); }
  unsuspend(_: ServiceRef) { return this.human('unsuspend'); }
  terminate(_: ServiceRef) { return this.human('terminate'); }
}
