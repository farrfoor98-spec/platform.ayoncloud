import type { OrderStatus, ServiceStatus } from '@ayon/types';
import { InvalidTransitionError } from '@ayon/lib-errors';

/** Разрешённые переходы. Одна таблица на этапы 1 и 2: меняется только, КТО двигает статус. */
export const orderTransitions: Record<OrderStatus, readonly OrderStatus[]> = {
  draft: ['awaiting_payment', 'cancelled'],
  awaiting_payment: ['paid', 'cancelled'],
  paid: ['provisioning', 'refunded'],
  provisioning: ['completed', 'refunded'],
  completed: ['refunded'],
  cancelled: [],
  refunded: [],
};

export const serviceTransitions: Record<ServiceStatus, readonly ServiceStatus[]> = {
  pending: ['provisioning', 'terminated'],
  provisioning: ['active', 'failed'],
  active: ['suspended', 'terminated'],
  suspended: ['active', 'terminated'],
  failed: ['provisioning', 'terminated'],
  terminated: [],
};

export function assertOrderTransition(from: OrderStatus, to: OrderStatus): void {
  if (!orderTransitions[from].includes(to)) throw new InvalidTransitionError('order', from, to);
}
export function assertServiceTransition(from: ServiceStatus, to: ServiceStatus): void {
  if (!serviceTransitions[from].includes(to)) throw new InvalidTransitionError('service', from, to);
}
