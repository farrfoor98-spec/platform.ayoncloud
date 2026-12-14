'use client';
/** Обращения в админке (change add-support-tickets): загрузка, файлы, подписи авторов. */
import { at, staffRoleLabel } from '@ayon/dictionary';
import type { StaffRole } from '@ayon/types';
import { API_URL, LOCALE, ayon, formError } from './api';

export type QueueStatus = 'open' | 'new' | 'in_progress' | 'waiting_client' | 'resolved';
export const loadQueue = (status: QueueStatus) => ayon('GET /v1/admin/tickets', { query: { status } });
export const loadTicket = (number: number) => ayon('GET /v1/admin/tickets/:number', { params: { number } });
export const loadAssignees = () => ayon('GET /v1/admin/tickets/assignees', {});
export type StaffTicket = Awaited<ReturnType<typeof loadTicket>>;

export async function uploadFile(file: File): Promise<string> {
  const form = new FormData();
  form.append('file', file, file.name);
  try {
    return (await ayon('POST /v1/attachments', { body: form })).id;
  } catch (e) {
    throw new Error(formError(e).message);
  }
}

export async function openFile(id: string): Promise<void> {
  const { url } = await ayon('GET /v1/attachments/:id/url', { params: { id } });
  window.location.assign(API_URL + url);
}

/** Клиент — по имени, сотрудник — «Фаррух, инженер» (в админке полное имя). */
export function authorLabel(a: StaffTicket['messages'][number]['author']): string {
  if (a.role === 'client') return a.name;
  return `${a.name}, ${staffRoleLabel[a.role as StaffRole][LOCALE].toLowerCase()}`;
}

/** «35 мин», «2 ч 5 мин». */
export function waitingText(since: string, now = Date.now()): string {
  const min = Math.max(0, Math.floor((now - new Date(since).getTime()) / 60_000));
  return min < 60 ? at('waitingMinutes', LOCALE, { n: String(min) }) : at('waitingHours', LOCALE, { h: String(Math.floor(min / 60)), m: String(min % 60) });
}
