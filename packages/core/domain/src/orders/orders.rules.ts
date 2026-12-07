import type { OrderStatus } from '@ayon/types';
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

export function assertOrderTransition(from: OrderStatus, to: OrderStatus): void {
  if (!orderTransitions[from].includes(to)) throw new InvalidTransitionError('order', from, to);
}
