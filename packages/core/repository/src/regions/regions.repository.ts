import { asc, eq } from 'drizzle-orm';
import { type Db, regions, auditLog } from '@ayon/db';
import type { RegionStatus } from '@ayon/types';
import { NotFoundError } from '@ayon/lib-errors';
import { CLIENT_REGION_ORDER, clientLaunchNote, isRegionVisibleToClients, normalizeLaunchNote } from '@ayon/domain';
import { OutboxRepository } from '../outbox/outbox.repository';
import type { Region, RegionPatch } from './regions.types';

type Row = typeof regions.$inferSelect;
const toRegion = (r: Row): Region => ({ id: r.id, name: r.name, lat: Number(r.lat), lon: Number(r.lon), status: r.status as RegionStatus, launchNote: r.launchNote });

/**
 * Регионы и дата-центры (change add-regions, spec regions). Статус — данные в базе, меняет администратор.
 * Правка: строка блокируется (FOR UPDATE), аудит и событие region-status-changed — в той же транзакции.
 */
export class RegionsRepository {
  constructor(private readonly db: Db) {}

  /** Для клиентов: без «скрыт», порядок live → build → plan, внутри — sort_order. Заметка — только у build и plan. */
  async listForClients(): Promise<Region[]> {
    const rows = await this.db.select().from(regions).orderBy(asc(regions.sortOrder), asc(regions.id));
    return rows
      .map(toRegion)
      .filter((r) => isRegionVisibleToClients(r.status))
      .sort((a, b) => CLIENT_REGION_ORDER.indexOf(a.status) - CLIENT_REGION_ORDER.indexOf(b.status))
      .map((r) => ({ ...r, launchNote: clientLaunchNote(r.status, r.launchNote) }));
  }

  /** Для админки: все регионы по sort_order. */
  async listAll(): Promise<Region[]> {
    const rows = await this.db.select().from(regions).orderBy(asc(regions.sortOrder), asc(regions.id));
    return rows.map(toRegion);
  }

  async byId(id: string): Promise<Region | null> {
    const [r] = await this.db.select().from(regions).where(eq(regions.id, id));
    return r ? toRegion(r) : null;
  }

  /**
   * Смена статуса и заметки. Смена статуса → аудит region.status.changed и событие region-status-changed;
   * только заметки → аудит region.note.changed без события; без изменений — ничего не пишется.
   */
  async update(id: string, patch: RegionPatch, actorId: string): Promise<Region> {
    return this.db.transaction(async (tx) => {
      const [cur] = await tx.select().from(regions).where(eq(regions.id, id)).for('update');
      if (!cur) throw new NotFoundError('region');
      const from = cur.status as RegionStatus;
      const note = patch.launchNote === undefined ? cur.launchNote : normalizeLaunchNote(patch.launchNote);
      const statusChanged = patch.status !== from;
      const noteChanged = note !== cur.launchNote;
      if (!statusChanged && !noteChanged) return toRegion(cur);

      const [row] = await tx.update(regions).set({ status: patch.status, launchNote: note, updatedAt: new Date() })
        .where(eq(regions.id, id)).returning();
      if (statusChanged) {
        await tx.insert(auditLog).values({ actorId, action: 'region.status.changed', entity: 'region', entityId: id, meta: { from, to: patch.status } });
        await OutboxRepository.enqueue(tx, 'region-status-changed', id, { from, to: patch.status });
      }
      if (noteChanged) {
        await tx.insert(auditLog).values({ actorId, action: 'region.note.changed', entity: 'region', entityId: id, meta: { from: cur.launchNote, to: note } });
      }
      return toRegion(row!);
    });
  }
}
