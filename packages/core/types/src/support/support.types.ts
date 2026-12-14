import { z } from 'zod';

/** Обращения в поддержку (change add-support-tickets). */
export const TicketStatus = z.enum(['new', 'in_progress', 'waiting_client', 'resolved']);
export type TicketStatus = z.infer<typeof TicketStatus>;

/** Что произошло с обращением — вход nextTicketStatus в @ayon/domain. */
export const TicketEvent = z.enum(['client_message', 'staff_reply', 'staff_note', 'staff_resolve', 'staff_reopen', 'auto_close']);
export type TicketEvent = z.infer<typeof TicketEvent>;

/** Форматы вложений: определяются по содержимому файла, не по имени. */
export const AttachmentKind = z.enum(['png', 'jpg', 'pdf', 'txt', 'log']);
export type AttachmentKind = z.infer<typeof AttachmentKind>;

export const TICKET_SUBJECT_MIN = 5;
export const TICKET_SUBJECT_MAX = 120;
export const TICKET_TEXT_MAX = 10_000;
export const ATTACHMENTS_PER_MESSAGE = 5;
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
