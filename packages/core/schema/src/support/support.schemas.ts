import { z } from 'zod';
import { ATTACHMENTS_PER_MESSAGE, AttachmentKind, TICKET_SUBJECT_MAX, TICKET_SUBJECT_MIN, TICKET_TEXT_MAX, TicketStatus } from '@ayon/types';

/**
 * Обращения в поддержку (change add-support-tickets, spec support).
 * У клиента и сотрудника — разные DTO: в клиентском нет поля заметки и самих заметок (их отсекает запрос в репозитории).
 */

export const TicketNumberParams = z.object({ number: z.coerce.number().int().positive() });

const text = z.string().trim().min(1, 'ticket_text_length').max(TICKET_TEXT_MAX, 'ticket_text_length');
const attachmentIds = z.array(z.string().uuid()).max(ATTACHMENTS_PER_MESSAGE, 'attachment_limit').default([]);

export const CreateTicketBody = z.object({
  subject: z.string().trim().min(TICKET_SUBJECT_MIN, 'ticket_subject_length').max(TICKET_SUBJECT_MAX, 'ticket_subject_length'),
  text,
  serviceId: z.string().uuid().nullable().optional(),
  attachmentIds,
});
export const TicketMessageBody = z.object({ text, attachmentIds });
export const StaffTicketMessageBody = z.object({ text, internal: z.boolean(), attachmentIds });
export const StaffTicketPatchBody = z.object({
  status: z.enum(['resolved', 'in_progress']).optional(),
  assigneeId: z.string().uuid().nullable().optional(),
});
export const TicketQueueQuery = z.object({ status: z.enum(['open', ...TicketStatus.options]).optional() });

export const TicketAttachmentDto = z.object({ id: z.string().uuid(), fileName: z.string(), kind: AttachmentKind, sizeBytes: z.number().int() });
export type TicketAttachmentDto = z.infer<typeof TicketAttachmentDto>;

/** Автор: клиент или должность сотрудника. Клиенту сотрудник приходит только с именем (первым словом). */
export const TicketAuthorRole = z.enum(['client', 'engineer', 'accountant', 'moderator', 'admin']);
const author = z.object({ userId: z.string().uuid(), name: z.string(), role: TicketAuthorRole });
const service = z.object({ id: z.string().uuid(), name: z.string() }).nullable();

export const ClientTicketMessageDto = z.object({
  id: z.string().uuid(), body: z.string(), createdAt: z.string().datetime(), author, attachments: z.array(TicketAttachmentDto),
}).strict();
export const ClientTicketListItemDto = z.object({
  id: z.string().uuid(), number: z.number().int(), subject: z.string(), status: TicketStatus, service,
  createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
});
export type ClientTicketListItemDto = z.infer<typeof ClientTicketListItemDto>;
export const ClientTicketDto = ClientTicketListItemDto.extend({
  resolvedAt: z.string().datetime().nullable(), canReply: z.boolean(), messages: z.array(ClientTicketMessageDto),
});
export type ClientTicketDto = z.infer<typeof ClientTicketDto>;

export const StaffTicketMessageDto = ClientTicketMessageDto.extend({ internal: z.boolean() });
export const StaffQueueItemDto = z.object({
  id: z.string().uuid(), number: z.number().int(), subject: z.string(), status: TicketStatus,
  account: z.object({ id: z.string().uuid(), name: z.string() }),
  assignee: z.object({ id: z.string().uuid(), fullName: z.string() }).nullable(),
  waitingSince: z.string().datetime().nullable(), createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
});
export type StaffQueueItemDto = z.infer<typeof StaffQueueItemDto>;
export const StaffTicketDto = StaffQueueItemDto.extend({
  service, resolvedAt: z.string().datetime().nullable(), messages: z.array(StaffTicketMessageDto),
});
export type StaffTicketDto = z.infer<typeof StaffTicketDto>;
export const TicketAssigneeDto = z.object({ id: z.string().uuid(), fullName: z.string(), role: z.string() });

export const TicketCreatedDto = z.object({ number: z.number().int() });

/** Загрузка: multipart с полем file. В браузере тело — FormData (fetcher отправляет его как есть). */
export const AttachmentUploadBody = z.custom<FormData>((v) => typeof FormData !== 'undefined' && v instanceof FormData);
/** Ссылка на скачивание: относительный путь API с подписью, живёт 10 минут. */
export const AttachmentUrlDto = z.object({ url: z.string(), expiresAt: z.string().datetime() });
