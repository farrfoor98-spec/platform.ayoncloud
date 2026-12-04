import type { Registrar, RegistrarOutcome } from '@ayon/domain';

/** Этап 1: сотрудник регистрирует домен в панели реестра .tj и закрывает задачу. */
export class ManualRegistrar implements Registrar {
  readonly id = 'manual';
  async checkAvailability(fqdns: string[]) { return Object.fromEntries(fqdns.map((d) => [d, 'unknown' as const])); }
  async register(): Promise<RegistrarOutcome> { return { status: 'waiting_human' }; }
  async renew(): Promise<RegistrarOutcome> { return { status: 'waiting_human' }; }
  async setNameservers(): Promise<RegistrarOutcome> { return { status: 'waiting_human' }; }
}
