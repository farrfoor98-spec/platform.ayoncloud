import { domainTaskKindLabel, formatMoney, formatTjDeadline, outboxEventKindLabel, st } from '@ayon/dictionary';
import { OutboxEventKind } from '@ayon/types';
import type { StaffMessageSpec, Urls } from '../dispatch/message.types';
import { link } from './layout.template';

/** Текст сообщения в Telegram-группу сотрудников — на русском, обычный текст. */
export function renderStaff(m: StaffMessageSpec, urls: Urls, now = new Date()): string {
  switch (m.template) {
    case 'staff-invoice-created':
      return st('invoiceCreated', { invoice: m.data.invoice, amount: formatMoney(m.data.amountDirams, 'ru'), account: m.data.accountName, url: link(urls.admin, 'payments') });
    case 'staff-task-waiting':
    case 'staff-task-overdue':
      if (m.data.domain) {
        return st(m.template === 'staff-task-waiting' ? 'domainTaskWaiting' : 'domainTaskOverdue', {
          task: domainTaskKindLabel[m.data.domain.kind].ru, domain: m.data.domain.fqdn,
          due: m.data.dueAt ? formatTjDeadline(m.data.dueAt, now) : '—', url: link(urls.admin, 'provisioning'),
        });
      }
      return st(m.template === 'staff-task-waiting' ? 'taskWaiting' : 'taskOverdue', {
        plan: m.data.planName, region: m.data.regionName ?? st('noRegion'),
        due: m.data.dueAt ? formatTjDeadline(m.data.dueAt, now) : '—', url: link(urls.admin, 'provisioning'),
      });
    case 'staff-event-dead': {
      const kind = OutboxEventKind.safeParse(m.data.kind);
      return st('eventDead', {
        kind: m.data.kind, label: kind.success ? outboxEventKindLabel[kind.data].ru : '—', error: m.data.error,
        url: m.data.onScreen ? link(urls.admin, 'notifications') : link(urls.admin, 'provisioning'),
      });
    }
  }
}
