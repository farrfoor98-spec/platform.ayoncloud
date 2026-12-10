/**
 * Каталог (change add-catalog-admin, spec catalog). Чистые правила без базы.
 * Пределы значений тарифа проверяет zod-схема в @ayon/schema (catalog.schemas.ts).
 */
import type { PlanStatus, ProductKind } from '@ayon/types';
import { AppError } from '@ayon/lib-errors';

/** Статус хранится двумя флагами: «Продаётся» = public && inStock, «Под заказ» = public && !inStock, «Снят» = !public. */
export function planStatus(p: { isPublic: boolean; inStock: boolean }): PlanStatus {
  if (!p.isPublic) return 'withdrawn';
  return p.inStock ? 'on_sale' : 'on_request';
}

export function planStatusFlags(status: PlanStatus): { isPublic: boolean; inStock: boolean } {
  return { isPublic: status !== 'withdrawn', inStock: status === 'on_sale' };
}

/** Снятый тариф не виден в каталоге и не принимается в новых заказах. */
export function isPlanOrderable(status: PlanStatus): boolean {
  return status !== 'withdrawn';
}

/** Цена за единицу срока в дирамах: у серверов — за месяц, у домена — регистрация за год (колонка price_monthly). */
export function planPrice(plan: { kind: ProductKind; priceMonthly: number }): { dirams: number; per: 'month' | 'year' } {
  return { dirams: plan.priceMonthly, per: plan.kind === 'domain' ? 'year' : 'month' };
}

/**
 * Цена продления, которая фиксируется в заказе и услуге (order_items.renew_price → services.renew_price):
 * сервер — тариф + дополнения за месяц; домен — specs.renewPrice за год.
 */
export function renewPrice(plan: { kind: ProductKind; priceMonthly: number; specs: { renewPrice?: number } }, addonsMonthly: number[] = []): number {
  if (plan.kind === 'domain') return plan.specs.renewPrice ?? plan.priceMonthly;
  return plan.priceMonthly + addonsMonthly.reduce((s, a) => s + a, 0);
}

/** Скидка за срок применяется к VPS и выделенным, к доменам — нет. */
export function periodDiscountPercent(kind: ProductKind, percent: number): number {
  return kind === 'domain' ? 0 : percent;
}

/** Образы, которые новый тариф получает по умолчанию: все активные группы `os`; у домена — никаких. */
export function defaultOsIds(kind: ProductKind, images: { id: string; group: string; isActive: boolean }[]): string[] {
  if (kind === 'domain') return [];
  return images.filter((i) => i.isActive && i.group === 'os').map((i) => i.id);
}

/**
 * Проверка при оформлении (вызывает сервис заказа add-vps-ordering / add-domain-ordering).
 * Снят → 409 plan_unavailable; итог вырос → 409 price_changed с новым итогом; итог тот же или меньше — заказ по серверному итогу.
 */
export function assertCheckout(p: { status: PlanStatus; serverTotal: number; expectedTotal: number }): void {
  if (!isPlanOrderable(p.status)) throw new AppError('plan_unavailable', 'Тариф больше не продаётся', 409);
  if (p.serverTotal > p.expectedTotal) {
    throw new AppError('price_changed', `Цена изменилась: теперь ${formatSomoni(p.serverTotal)} сомони`, 409, { total: p.serverTotal });
  }
}

/** 19900 → «199», 62415 → «624,15». */
function formatSomoni(dirams: number): string {
  const s = Math.floor(dirams / 100);
  const d = dirams % 100;
  return d ? `${s},${String(d).padStart(2, '0')}` : String(s);
}
