import type { PlanSpecs } from '@ayon/db';
import type { OrderStatus, ServiceStatus } from '@ayon/types';

/** Услуги клиента и очередь выдачи (change add-manual-provisioning). Пароля здесь нет — только CredentialsRepository.reveal. */
export interface ServiceProgress {
  orderNumber: number;
  orderStatus: OrderStatus;
  createdAt: Date;
  paidAt: Date | null;
  /** Срок открытой задачи выдачи; null — задачи нет или срок не задан. */
  dueAt: Date | null;
}

export interface ServiceSummary {
  id: string;
  name: string;
  kind: 'vps' | 'dedicated' | 'domain';
  status: ServiceStatus;
  provider: string;
  plan: { name: string; specs: PlanSpecs };
  region: { id: string; name: string } | null;
  ipv4: string | null;
  paidUntil: Date | null;
  createdAt: Date;
  capabilities: string[];
  /** Ход заказа, пока услуга не выдана (pending, provisioning, failed). */
  progress: ServiceProgress | null;
}

export interface ServiceDetail extends ServiceSummary {
  osName: string | null;
  addons: string[];
  periodMonths: number | null;
  renewPrice: number | null;
  /** Логин и порт — не секрет; пароль — только через reveal. */
  access: { username: string; sshPort: number } | null;
}

export interface QueueTask {
  id: string;
  action: string;
  state: 'queued' | 'running' | 'waiting_human' | 'failed';
  dueAt: Date | null;
  createdAt: Date;
  lastError: string | null;
  service: { id: string; name: string; kind: 'vps' | 'dedicated' | 'domain'; status: ServiceStatus };
  account: { id: string; name: string };
  order: { number: number; periodMonths: number } | null;
  plan: { name: string; specs: PlanSpecs };
  region: { id: string; name: string } | null;
  osName: string | null;
  addons: string[];
}
