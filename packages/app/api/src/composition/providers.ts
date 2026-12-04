/**
 * Корень композиции провайдеров. ЕДИНСТВЕННОЕ место, где приложение знает о конкретных реализациях.
 * Этап 2 = новая строка здесь + plans.provisioner = '<id>' в админке.
 */
import type { Provisioner, Registrar, PaymentGateway } from '@ayon/domain';
import { NotFoundError } from '@ayon/lib-errors';
import { ManualProvisioner } from '@ayon/provisioner-manual';
import { ProxmoxProvisioner } from '@ayon/provisioner-proxmox';
import { ManualRegistrar } from '@ayon/registrar-manual';
import { ManualInvoiceGateway } from '@ayon/payment-manual-invoice';

function registry<T extends { id: string }>(kind: string, items: T[]) {
  const map = new Map(items.map((i) => [i.id, i]));
  return { get(id: string): T { const v = map.get(id); if (!v) throw new NotFoundError(`${kind} "${id}"`); return v; }, ids: [...map.keys()] };
}

export function buildProviders(env: NodeJS.ProcessEnv = process.env) {
  return {
    provisioners: registry<Provisioner>('provisioner', [
      new ManualProvisioner(),
      new ProxmoxProvisioner({ apiUrl: env.PROXMOX_API_URL ?? '', tokenId: env.PROXMOX_TOKEN_ID ?? '', tokenSecret: env.PROXMOX_TOKEN_SECRET ?? '', node: env.PROXMOX_NODE ?? '' }),
    ]),
    registrars: registry<Registrar>('registrar', [new ManualRegistrar()]),
    gateways: registry<PaymentGateway>('payment gateway', [new ManualInvoiceGateway()]),
  };
}
export type Providers = ReturnType<typeof buildProviders>;
