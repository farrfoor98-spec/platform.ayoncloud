import type { StaffDomainTask } from '../dispatch/message.types';
import type { TaskInfo } from '@ayon/repository';
import type { Handler } from './handler.types';

const DOMAIN_TASK: Record<string, StaffDomainTask['kind']> = { create: 'register', renew_domain: 'renew', set_nameservers: 'nameservers' };

/** Задача по домену (add-domain-ordering): тип задачи и имя домена; у серверов — нет. */
function domainOf(t: TaskInfo): StaffDomainTask | undefined {
  return t.serviceKind === 'domain' && DOMAIN_TASK[t.action] ? { kind: DOMAIN_TASK[t.action]!, fqdn: t.serviceName } : undefined;
}

/** Задача ушла инженеру: «Новая выдача: тариф, регион, срок до …». Выполненная к моменту отправки — без сообщения. */
export const provisioningTaskWaiting: Handler = async (ev, deps) => {
  const t = await deps.task(ev.aggregateId);
  if (!t || t.state === 'done') return [];
  return [{ channel: 'staff_chat', recipient: 'staff', template: 'staff-task-waiting', data: { planName: t.planName, regionName: t.regionName, dueAt: t.dueAt, domain: domainOf(t) } }];
};

/** Срок задачи прошёл, доступов нет: «Просрочена выдача». Событие ставится один раз на задачу (overdue_notified_at). */
export const provisioningTaskOverdue: Handler = async (ev, deps) => {
  const t = await deps.task(ev.aggregateId);
  if (!t || t.state === 'done') return [];
  return [{ channel: 'staff_chat', recipient: 'staff', template: 'staff-task-overdue', data: { planName: t.planName, regionName: t.regionName, dueAt: t.dueAt, domain: domainOf(t) } }];
};
