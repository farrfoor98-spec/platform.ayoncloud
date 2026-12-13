import { Inject, Injectable } from '@nestjs/common';
import { type Db } from '@ayon/db';
import type { ProductKind } from '@ayon/types';
import type { CheckoutDto, QuoteDto } from '@ayon/schema';
import { assertCheckout, assertRegionOrderable, invoiceLabel, normalizeDomainName, periodDiscountPercent, quote, renewPrice, zoneOf } from '@ayon/domain';
import { DomainsRepository, OrdersRepository, type CheckoutResult, type OrderContext } from '@ayon/repository';
import type { FieldCrypto } from '@ayon/lib-field-crypto';
import { AppError } from '@ayon/lib-errors';
import { DB, FIELD_CRYPTO } from '../../composition/tokens';

export interface QuoteInput { planId: string; periodMonths: number; addonIds: string[] }
export interface CheckoutBody extends QuoteInput { regionId: string; osTemplateId: string; hostname: string; expectedTotal: number; acceptTerms: true }
export interface DomainCheckoutBody { names: string[]; expectedTotal: number; acceptTerms: true }

/** Ошибка с полем, к которому она относится (details.field): мастер показывает её на своём шаге. */
function onField<T>(field: string, fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    if (e instanceof AppError) throw new AppError(e.code, e.message, e.status, { ...(e.details as object | undefined), field });
    throw e;
  }
}

const planUnavailable = () => new AppError('plan_unavailable', 'Тариф больше не продаётся', 409, { field: 'planId' });

/**
 * Заказ сервера (change add-vps-ordering, spec ordering). Цену считает только сервер по @ayon/domain;
 * проверки оформления — в той же транзакции, что и запись заказа и счёта (OrdersRepository).
 */
@Injectable()
export class OrdersService {
  private readonly orders: OrdersRepository;
  private readonly domains: DomainsRepository;
  constructor(@Inject(DB) private readonly db: Db, @Inject(FIELD_CRYPTO) crypto: FieldCrypto) {
    this.orders = new OrdersRepository(db);
    this.domains = new DomainsRepository(db, crypto);
  }

  /** Цена без записи: тариф снят → plan_unavailable, дополнения нет → addon_unavailable. */
  async quote(input: QuoteInput, kind?: ProductKind): Promise<QuoteDto> {
    const ctx = await this.orders.context({ ...input, addonIds: unique(input.addonIds) });
    return this.price(ctx, input, kind);
  }

  /** Оформление VPS или выделенного сервера: проверки по порядку design 3, затем заказ, позиция, счёт и событие. */
  async checkout(kind: 'vps' | 'dedicated', body: CheckoutBody, accountId: string, userId: string): Promise<CheckoutDto> {
    const addonIds = unique(body.addonIds);
    return this.db.transaction(async (tx) => {
      const ctx = await this.orders.context({ ...body, addonIds }, tx);
      const p = this.price(ctx, body, kind);
      const plan = ctx.plan!;
      // Снятый тариф — на шаге «Тариф» (field planId); подорожание — на шаге «Проверка» (без поля).
      try {
        assertCheckout({ status: plan.status, serverTotal: p.total, expectedTotal: body.expectedTotal });
      } catch (e) {
        throw e instanceof AppError && e.code === 'plan_unavailable' ? planUnavailable() : e;
      }
      onField('regionId', () => {
        assertRegionOrderable(ctx.region);
        if (!plan.regionIds.includes(body.regionId)) assertRegionOrderable(null);
      });
      if (!ctx.os?.isActive || !plan.osIds.includes(body.osTemplateId)) {
        throw new AppError('os_unavailable', 'Эта ОС недоступна для выбранного тарифа', 422, { field: 'osTemplateId' });
      }
      const r = await this.orders.checkout(tx, {
        accountId, userId, total: p.total, termsAcceptedAt: new Date(),
        items: [{
          planId: plan.id, regionId: body.regionId, periodMonths: body.periodMonths,
          config: { hostname: body.hostname, osTemplateId: body.osTemplateId, addonIds },
          price: p.total, renewPrice: p.renewPrice,
        }],
      });
      return checkoutDto(r);
    });
  }

  /**
   * Регистрация доменов на 1 год (change add-domain-ordering, spec domains → Domain checkout): все имена — один заказ и один счёт.
   * Порядок: имена и зоны → занятые у AYON → данные владельца → цена. Контакт владельца шифруется здесь же и едет в позиции.
   */
  async checkoutDomains(body: DomainCheckoutBody, accountId: string, userId: string): Promise<CheckoutDto> {
    const names = [...new Set(body.names.map((n) => n.trim().toLowerCase().replace(/\.$/, '')))];
    const zones = await this.domains.zones();
    const offers = names.map((fqdn, i) => {
      const zone = zoneOf(fqdn);
      const offer = zone && zones.find((z) => z.zone === zone);
      if (!offer) {
        const code = zone ? 'domain_zone_unsupported' : nameError(fqdn);
        throw new AppError(code, code, 400, { fields: { [`names.${i}`]: code }, fqdn });
      }
      return { fqdn, offer };
    });
    const registrant = await this.domains.sealRegistrant(accountId);
    if (!registrant.ok) throw new AppError('registrant_incomplete', 'registrant data incomplete', 422, { missing: registrant.missing });
    return this.db.transaction(async (tx) => {
      const taken = await this.domains.takenNames(names, tx);
      const busy = names.find((n) => taken.has(n));
      if (busy) throw new AppError('domain_taken', 'domain is taken', 409, { fqdn: busy });
      const total = offers.reduce((s, o) => s + o.offer.price, 0);
      assertCheckout({ status: 'on_sale', serverTotal: total, expectedTotal: body.expectedTotal });
      const r = await this.orders.checkout(tx, {
        accountId, userId, total, termsAcceptedAt: new Date(),
        items: offers.map(({ fqdn, offer }) => ({
          planId: offer.planId, regionId: null, periodMonths: 12,
          config: { domainName: fqdn, registrant: registrant.sealed },
          price: offer.price, renewPrice: offer.renewPrice,
        })),
      });
      return checkoutDto(r);
    });
  }

  /** Тариф нужного типа и не снят, дополнения существуют; цена — quote() со скидкой за срок. */
  private price(ctx: OrderContext, input: QuoteInput, kind?: ProductKind): QuoteDto {
    const plan = ctx.plan;
    if (!plan || plan.status === 'withdrawn' || plan.kind === 'domain' || (kind && plan.kind !== kind)) throw planUnavailable();
    if (ctx.addons.length !== unique(input.addonIds).length) throw new AppError('addon_unavailable', 'Это дополнение больше недоступно', 422, { field: 'addonIds' });
    const addonsMonthly = ctx.addons.map((a) => a.priceMonthly);
    const discountPercent = periodDiscountPercent(plan.kind, ctx.discountPercent);
    const q = quote({ monthly: plan.priceMonthly, months: input.periodMonths, discountPercent, addonsMonthly });
    return { ...q, renewPrice: renewPrice(plan, addonsMonthly), discountPercent };
  }
}

const unique = (ids: string[]) => [...new Set(ids)];

/** Почему имя без зоны из каталога не подходит: «x.ru» — зона, «-x.tj» и «pamir» без зоны — имя. */
function nameError(fqdn: string): 'domain_name_invalid' | 'domain_zone_unsupported' {
  try {
    normalizeDomainName(fqdn);
    return 'domain_name_invalid';
  } catch (e) {
    return e instanceof AppError && e.code === 'domain_zone_unsupported' ? 'domain_zone_unsupported' : 'domain_name_invalid';
  }
}

function checkoutDto(r: CheckoutResult): CheckoutDto {
  return {
    id: r.order.id, number: r.order.number, status: r.order.status, total: r.order.total, invoiceNumber: r.invoice.number,
    invoice: { id: r.invoice.id, number: r.invoice.number, label: invoiceLabel(r.invoice.number, r.invoice.createdAt), total: r.invoice.total, dueAt: r.invoice.dueAt.toISOString(), paidFromBalance: r.invoice.paidFromBalance },
  };
}
