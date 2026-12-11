import type { Handler } from './handler.types';

/** Задача ушла инженеру: «Новая выдача: тариф, регион, срок до …». Выполненная к моменту отправки — без сообщения. */
export const provisioningTaskWaiting: Handler = async (ev, deps) => {
  const t = await deps.task(ev.aggregateId);
  if (!t || t.state === 'done') return [];
  return [{ channel: 'staff_chat', recipient: 'staff', template: 'staff-task-waiting', data: { planName: t.planName, regionName: t.regionName, dueAt: t.dueAt } }];
};

/** Срок задачи прошёл, доступов нет: «Просрочена выдача». Событие ставится один раз на задачу (overdue_notified_at). */
export const provisioningTaskOverdue: Handler = async (ev, deps) => {
  const t = await deps.task(ev.aggregateId);
  if (!t || t.state === 'done') return [];
  return [{ channel: 'staff_chat', recipient: 'staff', template: 'staff-task-overdue', data: { planName: t.planName, regionName: t.regionName, dueAt: t.dueAt } }];
};
