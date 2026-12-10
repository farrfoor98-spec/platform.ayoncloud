import { and, asc, eq, inArray, notInArray, sql } from 'drizzle-orm';
import { type Db, addons, auditLog, orderItems, osTemplates, periodDiscounts, planOsTemplates, planRegions, plans, services } from '@ayon/db';
import type { CatalogAuditAction, CatalogEntity, OsGroup, ProductKind } from '@ayon/types';
import { AppError, NotFoundError } from '@ayon/lib-errors';
import { defaultOsIds, planStatus, planStatusFlags } from '@ayon/domain';
import type { AdminPlan, Addon, AddonInput, Catalog, CatalogPlan, OsImage, OsInput, PeriodDiscount, PlanInput, PlanSpecs } from './catalog.types';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type PlanRow = typeof plans.$inferSelect;

/** Услуги, которые считаются «активными» в списке тарифов: всё, кроме закрытых и неудавшихся. */
const ENDED = ['terminated', 'failed'] as const;

const toOs = (r: typeof osTemplates.$inferSelect): OsImage => ({ id: r.id, name: r.name, group: r.group as OsGroup, isActive: r.isActive });
const toAddon = (r: typeof addons.$inferSelect): Addon => ({ id: r.id, code: r.code, name: r.name, priceMonthly: r.priceMonthly });

/** Ошибка поля формы (как parse в app/api): validation_failed с { fields: { поле: код } }. */
const fieldError = (field: string, code: string) => new AppError('validation_failed', 'invalid request', 400, { fields: { [field]: code } });

/** Нарушение уникальности / внешнего ключа Postgres → ошибка поля вместо 500. */
function pgCode(e: unknown): string | undefined {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.code ?? err?.cause?.code;
}

/** Изменённые поля: { before, after } только с тем, что поменялось; null — изменений нет. */
function diff(before: object, after: object): { before: Record<string, unknown>; after: Record<string, unknown> } | null {
  const b: Record<string, unknown> = {};
  const a: Record<string, unknown> = {};
  const bo = before as Record<string, unknown>, ao = after as Record<string, unknown>;
  for (const k of Object.keys(ao)) {
    if (JSON.stringify(bo[k]) !== JSON.stringify(ao[k])) { b[k] = bo[k]; a[k] = ao[k]; }
  }
  return Object.keys(a).length ? { before: b, after: a } : null;
}

async function audit(tx: Tx, actorId: string, action: CatalogAuditAction, entity: CatalogEntity, entityId: string, meta: unknown) {
  await tx.insert(auditLog).values({ actorId, action, entity, entityId, meta });
}

/**
 * Каталог (change add-catalog-admin, spec catalog): тарифы, образы ОС, дополнения, скидки за срок.
 * Каждое изменение — в одной транзакции с записью audit_log (meta: { before, after }); без изменений — без записи.
 */
export class CatalogRepository {
  constructor(private readonly db: Db) {}

  /** Для клиентов без входа: без снятых тарифов и без выключенных образов. */
  async publicCatalog(): Promise<Catalog> {
    const [list, os, addonList, discounts] = await Promise.all([this.plansWithLinks(), this.listOs(), this.listAddons(), this.listDiscounts()]);
    const active = new Set(os.filter((o) => o.isActive).map((o) => o.id));
    return {
      plans: list.filter((p) => p.status !== 'withdrawn').map(({ provisioner: _p, activeServices: _a, canDelete: _c, ...p }) => ({ ...p, osIds: p.osIds.filter((id) => active.has(id)) })),
      os: os.filter((o) => o.isActive),
      addons: addonList,
      discounts,
    };
  }

  /** Для админки: все тарифы, включая снятые. */
  listPlans(): Promise<AdminPlan[]> {
    return this.plansWithLinks();
  }

  async planById(id: string): Promise<AdminPlan> {
    const p = (await this.plansWithLinks(id))[0];
    if (!p) throw new NotFoundError('plan');
    return p;
  }

  async createPlan(input: PlanInput, actorId: string): Promise<AdminPlan> {
    const id = await this.write(async (tx) => {
      const [row] = await tx.insert(plans).values({ ...planColumns(input) }).returning();
      const regionIds = input.kind === 'domain' ? [] : input.regionIds ?? [];
      if (regionIds.length) await tx.insert(planRegions).values(regionIds.map((regionId) => ({ planId: row!.id, regionId })));
      const osIds = defaultOsIds(input.kind, (await tx.select().from(osTemplates)).map(toOs));
      if (osIds.length) await tx.insert(planOsTemplates).values(osIds.map((osTemplateId) => ({ planId: row!.id, osTemplateId })));
      await audit(tx, actorId, 'catalog.plan.created', 'plan', row!.id, { before: null, after: { ...snapshot(row!, regionIds), osIds } });
      return row!.id;
    });
    return this.planById(id);
  }

  /** Полная правка тарифа. Тип менять нельзя; только смена статуса пишет catalog.plan.status_changed. */
  async updatePlan(id: string, input: PlanInput, actorId: string): Promise<AdminPlan> {
    await this.write(async (tx) => {
      const [cur] = await tx.select().from(plans).where(eq(plans.id, id)).for('update');
      if (!cur) throw new NotFoundError('plan');
      if (cur.kind !== input.kind) throw fieldError('kind', 'kind_locked');
      const curRegions = (await tx.select().from(planRegions).where(eq(planRegions.planId, id))).map((r) => r.regionId).sort();
      const regionIds = input.kind === 'domain' ? [] : [...new Set(input.regionIds ?? [])].sort();
      const before = snapshot(cur, curRegions);
      const [row] = await tx.update(plans).set({ ...planColumns(input), updatedAt: new Date() }).where(eq(plans.id, id)).returning();
      const change = diff(before, snapshot(row!, regionIds));
      if (!change) return;
      if ('regionIds' in change.after) {
        await tx.delete(planRegions).where(eq(planRegions.planId, id));
        if (regionIds.length) await tx.insert(planRegions).values(regionIds.map((regionId) => ({ planId: id, regionId })));
      }
      const onlyStatus = Object.keys(change.after).every((k) => k === 'status');
      await audit(tx, actorId, onlyStatus ? 'catalog.plan.status_changed' : 'catalog.plan.updated', 'plan', id, change);
    });
    return this.planById(id);
  }

  /** Удаление — только если на тариф не ссылается ни один заказ (в том числе отменённый) и ни одна услуга. */
  async deletePlan(id: string, actorId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [cur] = await tx.select().from(plans).where(eq(plans.id, id)).for('update');
      if (!cur) throw new NotFoundError('plan');
      const [{ used }] = await tx.execute<{ used: boolean }>(sql`SELECT EXISTS (SELECT 1 FROM ${orderItems} WHERE ${orderItems.planId} = ${id})
        OR EXISTS (SELECT 1 FROM ${services} WHERE ${services.planId} = ${id}) AS used`);
      if (used) throw new AppError('plan_in_use', 'По тарифу есть заказы или услуги — его можно только снять с продажи', 409);
      const regionIds = (await tx.select().from(planRegions).where(eq(planRegions.planId, id))).map((r) => r.regionId).sort();
      await tx.delete(planRegions).where(eq(planRegions.planId, id));
      await tx.delete(planOsTemplates).where(eq(planOsTemplates.planId, id));
      await tx.delete(plans).where(eq(plans.id, id));
      await audit(tx, actorId, 'catalog.plan.deleted', 'plan', id, { before: snapshot(cur, regionIds), after: null });
    });
  }

  /** Список совместимых образов тарифа целиком. У зоны домена образов нет. */
  async setPlanOs(id: string, osIds: string[], actorId: string): Promise<AdminPlan> {
    await this.write(async (tx) => {
      const [cur] = await tx.select().from(plans).where(eq(plans.id, id)).for('update');
      if (!cur) throw new NotFoundError('plan');
      const next = [...new Set(osIds)].sort();
      if (cur.kind === 'domain' && next.length) throw fieldError('osIds', 'field_required');
      const prev = (await tx.select().from(planOsTemplates).where(eq(planOsTemplates.planId, id))).map((r) => r.osTemplateId).sort();
      const change = diff({ osIds: prev }, { osIds: next });
      if (!change) return;
      await tx.delete(planOsTemplates).where(eq(planOsTemplates.planId, id));
      if (next.length) await tx.insert(planOsTemplates).values(next.map((osTemplateId) => ({ planId: id, osTemplateId })));
      await audit(tx, actorId, 'catalog.plan.os_changed', 'plan', id, change);
    });
    return this.planById(id);
  }

  async listOs(): Promise<OsImage[]> {
    return (await this.db.select().from(osTemplates).orderBy(asc(osTemplates.group), asc(osTemplates.name))).map(toOs);
  }

  async createOs(input: OsInput, actorId: string): Promise<OsImage> {
    return this.write(async (tx) => {
      const [row] = await tx.insert(osTemplates).values(input).returning().catch((e) => {
        throw pgCode(e) === '23505' ? fieldError('id', 'code_taken') : e;
      });
      await audit(tx, actorId, 'catalog.os_template.created', 'os_template', row!.id, { before: null, after: toOs(row!) });
      return toOs(row!);
    });
  }

  /** Выключенный образ пропадает из мастера; работающие серверы на нём не затрагиваются. */
  async updateOs(id: string, input: Omit<OsInput, 'id'>, actorId: string): Promise<OsImage> {
    return this.write(async (tx) => {
      const [cur] = await tx.select().from(osTemplates).where(eq(osTemplates.id, id)).for('update');
      if (!cur) throw new NotFoundError('os_template');
      const [row] = await tx.update(osTemplates).set(input).where(eq(osTemplates.id, id)).returning();
      const change = diff(toOs(cur), toOs(row!));
      if (change) await audit(tx, actorId, 'catalog.os_template.updated', 'os_template', id, change);
      return toOs(row!);
    });
  }

  async listAddons(): Promise<Addon[]> {
    return (await this.db.select().from(addons).orderBy(asc(addons.name))).map(toAddon);
  }

  async createAddon(input: AddonInput, actorId: string): Promise<Addon> {
    return this.write(async (tx) => {
      const [row] = await tx.insert(addons).values(input).returning();
      await audit(tx, actorId, 'catalog.addon.created', 'addon', row!.id, { before: null, after: toAddon(row!) });
      return toAddon(row!);
    });
  }

  async updateAddon(id: string, input: AddonInput, actorId: string): Promise<Addon> {
    return this.write(async (tx) => {
      const [cur] = await tx.select().from(addons).where(eq(addons.id, id)).for('update');
      if (!cur) throw new NotFoundError('addon');
      const [row] = await tx.update(addons).set({ ...input, updatedAt: new Date() }).where(eq(addons.id, id)).returning();
      const change = diff(toAddon(cur), toAddon(row!));
      if (change) await audit(tx, actorId, 'catalog.addon.updated', 'addon', id, change);
      return toAddon(row!);
    });
  }

  async listDiscounts(): Promise<PeriodDiscount[]> {
    return this.db.select().from(periodDiscounts).orderBy(asc(periodDiscounts.months));
  }

  /** Скидки за срок: одна запись аудита на каждый изменённый срок, entityId — число месяцев. */
  async setDiscounts(list: PeriodDiscount[], actorId: string): Promise<PeriodDiscount[]> {
    await this.db.transaction(async (tx) => {
      for (const d of list) {
        const [cur] = await tx.select().from(periodDiscounts).where(eq(periodDiscounts.months, d.months)).for('update');
        if (cur?.percent === d.percent) continue;
        await tx.insert(periodDiscounts).values(d).onConflictDoUpdate({ target: periodDiscounts.months, set: { percent: d.percent } });
        await audit(tx, actorId, 'catalog.period_discount.updated', 'period_discount', String(d.months),
          { before: cur ? { percent: cur.percent } : null, after: { percent: d.percent } });
      }
    });
    return this.listDiscounts();
  }

  /** Транзакция записи; занятый код тарифа или дополнения → code_taken, несуществующий регион или образ → ошибка поля. */
  private async write<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      return await this.db.transaction(fn);
    } catch (e) {
      const code = pgCode(e);
      if (code === '23505') throw fieldError('code', 'code_taken');
      if (code === '23503') throw fieldError('regionIds', 'field_required');
      throw e;
    }
  }

  /** Тарифы с регионами, образами, числом активных услуг и признаком «можно удалить». */
  private async plansWithLinks(id?: string): Promise<AdminPlan[]> {
    const rows = await this.db.select().from(plans).where(id ? eq(plans.id, id) : undefined).orderBy(asc(plans.kind), asc(plans.priceMonthly), asc(plans.code));
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const [regs, oss, active, usedOrders, usedServices] = await Promise.all([
      this.db.select().from(planRegions).where(inArray(planRegions.planId, ids)),
      this.db.select().from(planOsTemplates).where(inArray(planOsTemplates.planId, ids)),
      this.db.select({ planId: services.planId, n: sql<number>`count(*)::int` }).from(services)
        .where(and(inArray(services.planId, ids), notInArray(services.status, [...ENDED]))).groupBy(services.planId),
      this.db.selectDistinct({ planId: orderItems.planId }).from(orderItems).where(inArray(orderItems.planId, ids)),
      this.db.selectDistinct({ planId: services.planId }).from(services).where(inArray(services.planId, ids)),
    ]);
    const used = new Set([...usedOrders, ...usedServices].map((r) => r.planId));
    return rows.map((r) => ({
      ...toPlan(r),
      regionIds: regs.filter((x) => x.planId === r.id).map((x) => x.regionId).sort(),
      osIds: oss.filter((x) => x.planId === r.id).map((x) => x.osTemplateId).sort(),
      provisioner: r.provisioner,
      activeServices: active.find((x) => x.planId === r.id)?.n ?? 0,
      canDelete: !used.has(r.id),
    }));
  }
}

function toPlan(r: PlanRow): Omit<CatalogPlan, 'regionIds' | 'osIds'> {
  return { id: r.id, kind: r.kind as ProductKind, code: r.code, name: r.name, status: planStatus(r), priceMonthly: r.priceMonthly, specs: r.specs as PlanSpecs };
}

/** Поля тарифа для аудита: что видит администратор в форме. */
function snapshot(r: PlanRow, regionIds: string[]): Record<string, unknown> {
  return { code: r.code, name: r.name, status: planStatus(r), priceMonthly: r.priceMonthly, provisioner: r.provisioner, specs: r.specs, regionIds };
}

function planColumns(input: PlanInput) {
  return {
    kind: input.kind, code: input.code, name: input.name, priceMonthly: input.priceMonthly,
    provisioner: input.provisioner, specs: input.specs, ...planStatusFlags(input.status),
  };
}
