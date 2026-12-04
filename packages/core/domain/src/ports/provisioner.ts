import type { Capability, ProvisionResult } from '@ayon/types';

export interface ServiceRef {
  serviceId: string;
  externalId: string | null;
  planConfig: Record<string, unknown>;
  regionId: string | null;
  hostname: string;
  osTemplateId?: string;
  sshPublicKey?: string;
}

/** done — выполнено сразу; waiting_human — передано инженеру; failed — ошибка. */
export type ProvisionOutcome =
  | { kind: 'done'; result: ProvisionResult }
  | { kind: 'waiting_human'; reason: string }
  | { kind: 'failed'; error: string; retryable: boolean };

/**
 * Порт выдачи услуг. Единственное место, где этапы 1 и 2 отличаются.
 * Реализации живут в packages/provider/provisioner-*.
 */
export interface Provisioner {
  readonly id: string;               // совпадает с plans.provisioner
  capabilities(): Capability[];
  create(ref: ServiceRef): Promise<ProvisionOutcome>;
  suspend(ref: ServiceRef): Promise<ProvisionOutcome>;
  unsuspend(ref: ServiceRef): Promise<ProvisionOutcome>;
  terminate(ref: ServiceRef): Promise<ProvisionOutcome>;
  reboot?(ref: ServiceRef): Promise<ProvisionOutcome>;
  reinstall?(ref: ServiceRef, osTemplateId: string): Promise<ProvisionOutcome>;
}
