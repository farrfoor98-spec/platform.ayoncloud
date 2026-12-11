import { Inject, Injectable } from '@nestjs/common';
import type { Db } from '@ayon/db';
import type { FailedNotificationsDto } from '@ayon/schema';
import { NotificationsRepository } from '@ayon/repository';
import { AppError } from '@ayon/lib-errors';
import { DB } from '../../composition/tokens';

/** Неотправленные уведомления и «Отправить снова» (change add-notifications, spec notifications). */
@Injectable()
export class NotificationsService {
  private readonly repo: NotificationsRepository;
  constructor(@Inject(DB) db: Db) {
    this.repo = new NotificationsRepository(db);
  }

  async failed(): Promise<FailedNotificationsDto> {
    const items = await this.repo.listFailed();
    return { items: items.map((i) => ({ ...i, deadAt: i.deadAt.toISOString() })) };
  }

  async retry(eventId: string, actorId: string): Promise<{ ok: true }> {
    if (!(await this.repo.retry(eventId, actorId))) throw new AppError('notification_not_found', 'notification event not found', 404);
    return { ok: true };
  }
}
