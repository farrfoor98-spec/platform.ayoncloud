'use client';
/** Обращения в кабинете (change add-support-tickets): загрузка, файлы, подписи авторов. */
import { at, staffRoleLabel } from '@ayon/dictionary';
import type { StaffRole } from '@ayon/types';
import { API_URL, LOCALE, ayon, formError } from './api';

export const loadTickets = () => ayon('GET /v1/tickets', {});
export const loadTicket = (number: number) => ayon('GET /v1/tickets/:number', { params: { number } });
export type Ticket = Awaited<ReturnType<typeof loadTicket>>;

/** Файл уходит сразу; ошибка — готовым текстом из словаря («Файл больше 10 МБ»…). */
export async function uploadFile(file: File): Promise<string> {
  const form = new FormData();
  form.append('file', file, file.name);
  try {
    return (await ayon('POST /v1/attachments', { body: form })).id;
  } catch (e) {
    throw new Error(formError(e).message);
  }
}

/** Скачивание: подписанная ссылка на 10 минут, файл отдаётся «Сохранить как». */
export async function openFile(id: string): Promise<void> {
  const { url } = await ayon('GET /v1/attachments/:id/url', { params: { id } });
  window.location.assign(API_URL + url);
}

/** «Вы» — свои сообщения; сотрудник — «Фаррух, инженер». */
export function authorLabel(a: Ticket['messages'][number]['author'], meId: string): string {
  if (a.role === 'client') return a.userId === meId ? at('ticketYou', LOCALE) : a.name;
  return `${a.name}, ${staffRoleLabel[a.role as StaffRole][LOCALE].toLowerCase()}`;
}
