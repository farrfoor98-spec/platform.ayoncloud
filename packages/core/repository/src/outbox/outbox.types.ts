import type { OutboxEventKind } from '@ayon/types';

/** Событие, арендованное диспетчером на время обработки. */
export interface ClaimedEvent { id: string; kind: OutboxEventKind; aggregateId: string; payload: unknown; attempts: number }
