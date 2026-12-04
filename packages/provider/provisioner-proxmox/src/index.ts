import type { Capability } from '@ayon/types';
import type { Provisioner, ServiceRef, ProvisionOutcome } from '@ayon/domain';

export interface ProxmoxConfig { apiUrl: string; tokenId: string; tokenSecret: string; node: string }

/**
 * Этап 2 — заготовка. Включается тарифом: plans.provisioner = 'proxmox'.
 * Реализация — отдельный OpenSpec change (add-proxmox-provisioner).
 * Пока передаёт работу человеку, чтобы случайное включение ничего не сломало.
 */
export class ProxmoxProvisioner implements Provisioner {
  readonly id = 'proxmox';
  constructor(private readonly cfg: ProxmoxConfig) {}
  capabilities(): Capability[] { return ['power', 'reinstall', 'console', 'snapshots', 'metrics', 'resize']; }
  private notYet(): Promise<ProvisionOutcome> { return Promise.resolve({ kind: 'waiting_human', reason: 'proxmox: not implemented' }); }
  create(_: ServiceRef) { return this.notYet(); }
  suspend(_: ServiceRef) { return this.notYet(); }
  unsuspend(_: ServiceRef) { return this.notYet(); }
  terminate(_: ServiceRef) { return this.notYet(); }
  reboot(_: ServiceRef) { return this.notYet(); }
  reinstall(_: ServiceRef, __: string) { return this.notYet(); }
}
