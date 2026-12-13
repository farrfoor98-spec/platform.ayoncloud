import { z } from 'zod';
import { Capability, DomainTaskKind, OrderStatus, ServiceStatus } from '@ayon/types';

/** Услуги клиента и очередь выдачи (change add-manual-provisioning, spec service-provisioning). Пароля нет нигде, кроме ответа reveal. */
const Kind = z.enum(['vps', 'dedicated', 'domain']);
const PlanDto = z.object({
  name: z.string(),
  specs: z.object({ cpu: z.number().optional(), ramGb: z.number().optional(), diskGb: z.number().optional(), cpuModel: z.string().optional(), disks: z.array(z.object({ type: z.string(), sizeGb: z.number() })).optional() }),
});
const RegionRefDto = z.object({ id: z.string(), name: z.string() });

/** Ход заказа, пока услуга не выдана: «Заказ → Оплата → Установка → Доступ». */
export const ServiceProgressDto = z.object({
  orderNumber: z.number().int(), orderStatus: OrderStatus, createdAt: z.string().datetime(),
  paidAt: z.string().datetime().nullable(), dueAt: z.string().datetime().nullable(),
});

export const ServiceListItemDto = z.object({
  id: z.string().uuid(), name: z.string(), kind: Kind, status: ServiceStatus, plan: PlanDto, region: RegionRefDto.nullable(),
  ipv4: z.string().nullable(), paidUntil: z.string().datetime().nullable(), createdAt: z.string().datetime(),
  capabilities: z.array(Capability), progress: ServiceProgressDto.nullable(),
});
export type ServiceListItemDto = z.infer<typeof ServiceListItemDto>;

export const ServiceDto = ServiceListItemDto.extend({
  osName: z.string().nullable(), addons: z.array(z.string()), periodMonths: z.number().int().nullable(), renewPrice: z.number().int().nullable(),
  /** Логин и порт — не секрет; пароль — только POST …/credentials/reveal. */
  access: z.object({ username: z.string(), sshPort: z.number().int() }).nullable(),
});
export type ServiceDto = z.infer<typeof ServiceDto>;

export const RevealedCredentialsDto = z.object({ username: z.string(), sshPort: z.number().int(), password: z.string().nullable() });
export type RevealedCredentialsDto = z.infer<typeof RevealedCredentialsDto>;

/** Строка «Очереди выдачи»: всё, что нужно инженеру для сборки сервера. */
export const ProvisioningTaskDto = z.object({
  id: z.string().uuid(), action: z.string(), state: z.enum(['queued', 'running', 'waiting_human', 'failed']),
  dueAt: z.string().datetime().nullable(), overdue: z.boolean(), createdAt: z.string().datetime(), lastError: z.string().nullable(),
  service: z.object({ id: z.string().uuid(), name: z.string(), kind: Kind, status: ServiceStatus }),
  account: z.object({ id: z.string().uuid(), name: z.string() }),
  order: z.object({ number: z.number().int(), periodMonths: z.number().int() }).nullable(),
  plan: PlanDto, region: RegionRefDto.nullable(), osName: z.string().nullable(), addons: z.array(z.string()),
  /** Задача по домену (add-domain-ordering): тип, имя, текущая дата окончания, NS, номер счёта продления. У серверов — null. */
  domain: z.object({
    kind: DomainTaskKind, domainId: z.string().uuid(), fqdn: z.string(), expiresAt: z.string().datetime().nullable(),
    nameservers: z.array(z.string()), invoiceNumber: z.number().int().nullable(), price: z.number().int().nullable(),
  }).nullable(),
});
export type ProvisioningTaskDto = z.infer<typeof ProvisioningTaskDto>;

/** Ответ на «Выдать доступ»: услуга без пароля. */
export const ProvisionedServiceDto = z.object({ id: z.string().uuid(), status: ServiceStatus, ipv4: z.string().nullable() });
