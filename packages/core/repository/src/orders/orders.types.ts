import type { OrderStatus, PlanStatus, ProductKind, RegionStatus } from '@ayon/types';
import type { PlanSpecs } from '../catalog/catalog.types';

/** Что нужно сервису заказа для цены и проверок оформления (change add-vps-ordering). null — такой записи нет. */
export interface OrderContext {
  plan: { id: string; kind: ProductKind; status: PlanStatus; priceMonthly: number; specs: PlanSpecs; regionIds: string[]; osIds: string[] } | null;
  region: { id: string; status: RegionStatus } | null;
  os: { id: string; isActive: boolean } | null;
  /** Найденные дополнения; если их меньше, чем запрошено, — какого-то нет. */
  addons: { id: string; priceMonthly: number }[];
  discountPercent: number;
}

export interface OrderContextQuery { planId: string; periodMonths: number; addonIds: string[]; regionId?: string; osTemplateId?: string }

/** Позиция, уже проверенная и посчитанная сервисом. Цены — дирамы. */
export interface CheckoutItem {
  planId: string; regionId: string | null; periodMonths: number;
  /** Сервер — имя, ОС, дополнения; домен — имя и данные владельца из DomainsRepository.sealRegistrant (add-domain-ordering). */
  config: { hostname: string; osTemplateId: string; addonIds: string[] } | { domainName: string; registrant: string };
  price: number; renewPrice: number;
}

export interface CheckoutInput { accountId: string; userId: string; items: CheckoutItem[]; total: number; termsAcceptedAt: Date }

export interface CheckoutResult {
  order: { id: string; number: number; status: OrderStatus; total: number };
  invoice: { id: string; number: number; total: number; dueAt: Date; createdAt: Date; paidFromBalance: boolean };
}

export interface MarkPaidResult { serviceIds: string[]; taskIds: string[] }
