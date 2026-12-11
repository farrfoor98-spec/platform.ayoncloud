import { and, eq, isNull, sql } from 'drizzle-orm';
import { type Db, type Tx, outboxEvents } from '@ayon/db';
import type { OutboxEventKind } from '@ayon/types';
import type { ClaimedEvent } from './outbox.types';

const MAX_ATTEMPTS = 8;

export class OutboxRepository {
  constructor(private readonly db: Db) {}

  /** Вызывать ТОЛЬКО внутри транзакции, которая меняет сами данные. */
  static async enqueue(tx: Tx, kind: OutboxEventKind, aggregateId: string, payload: Record<string, unknown> = {}) {
    await tx.insert(outboxEvents).values({ kind, aggregateId, payload });
  }

  /**
   * Забирает пачку событий нужных видов и арендует их на leaseSeconds.
   * SKIP LOCKED позволяет запускать несколько копий диспетчера.
   */
  async claim(kinds: OutboxEventKind[], limit = 50, leaseSeconds = 60): Promise<ClaimedEvent[]> {
    const rows = await this.db.execute(sql`
      UPDATE outbox_events SET claimed_until = now() + make_interval(secs => ${leaseSeconds}), attempts = attempts + 1
      WHERE id IN (
        SELECT id FROM outbox_events
        WHERE kind IN ${kinds} AND dead_at IS NULL AND available_at <= now()
          AND (claimed_until IS NULL OR claimed_until < now())
        ORDER BY available_at
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING id, kind, aggregate_id AS "aggregateId", payload, attempts`);
    return rows as unknown as ClaimedEvent[];
  }

  /** Успех: событие удаляется. */
  async complete(id: string) {
    await this.db.delete(outboxEvents).where(eq(outboxEvents.id, id));
  }

  /** Ошибка: повтор через 2^attempts × 15 с, после MAX_ATTEMPTS — dead letter. */
  async fail(e: ClaimedEvent, error: string) {
    if (e.attempts >= MAX_ATTEMPTS) return this.kill(e, error);
    const delaySec = Math.min(15 * 2 ** e.attempts, 6 * 3600);
    await this.db.update(outboxEvents).set({
      lastError: error.slice(0, 2000),
      claimedUntil: null,
      availableAt: sql`now() + make_interval(secs => ${delaySec})`,
    }).where(eq(outboxEvents.id, e.id));
  }

  /**
   * Сразу в dead letter, без повторов (постоянная ошибка или исчерпаны попытки).
   * В той же транзакции — событие outbox-event-dead для сотрудников (change add-notifications, решение 7);
   * для самого outbox-event-dead — нет, иначе цикл.
   */
  async kill(e: ClaimedEvent, error: string) {
    const lastError = error.slice(0, 2000);
    await this.db.transaction(async (tx) => {
      const [row] = await tx.update(outboxEvents)
        .set({ lastError, claimedUntil: null, deadAt: sql`now()` })
        .where(and(eq(outboxEvents.id, e.id), isNull(outboxEvents.deadAt)))
        .returning({ id: outboxEvents.id });
      if (row && e.kind !== 'outbox-event-dead') {
        await OutboxRepository.enqueue(tx, 'outbox-event-dead', e.id, { eventId: e.id, kind: e.kind, error: lastError.slice(0, 300) });
      }
    });
  }
}
