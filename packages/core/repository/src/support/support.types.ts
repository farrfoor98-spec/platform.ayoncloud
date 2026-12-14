import type { AttachmentKind, TicketStatus } from '@ayon/types';

/** Роль автора сообщения: клиент или должность сотрудника. */
export type TicketAuthorRole = 'client' | 'engineer' | 'accountant' | 'moderator' | 'admin';

export interface TicketAttachmentItem { id: string; fileName: string; kind: AttachmentKind; sizeBytes: number }

/** Сообщение для клиента: заметок здесь не бывает, у сотрудника — только имя (первое слово). */
export interface ClientTicketMessage {
  id: string;
  body: string;
  createdAt: Date;
  author: { userId: string; name: string; role: TicketAuthorRole };
  attachments: TicketAttachmentItem[];
}
export interface StaffTicketMessage extends ClientTicketMessage { internal: boolean }

export interface ClientTicketListItem {
  id: string; number: number; subject: string; status: TicketStatus;
  service: { id: string; name: string } | null; createdAt: Date; updatedAt: Date;
}

export interface ClientTicketView extends ClientTicketListItem {
  resolvedAt: Date | null;
  /** Ответить можно (нерешённое или решённое не больше 14 дней назад). */
  canReply: boolean;
  messages: ClientTicketMessage[];
}

export interface StaffQueueItem {
  id: string; number: number; subject: string; status: TicketStatus;
  account: { id: string; name: string };
  assignee: { id: string; fullName: string } | null;
  waitingSince: Date | null; createdAt: Date; updatedAt: Date;
}

export interface StaffTicketView extends StaffQueueItem {
  service: { id: string; name: string } | null;
  resolvedAt: Date | null;
  messages: StaffTicketMessage[];
}

export type QueueFilter = 'open' | TicketStatus;

export interface CreateTicketInput { accountId: string; userId: string; subject: string; text: string; serviceId: string | null; attachmentIds: string[] }
export interface StaffUpdateInput { status?: 'resolved' | 'in_progress'; assigneeId?: string | null }

export interface NewAttachment { userId: string; storageKey: string; fileName: string; kind: AttachmentKind; sizeBytes: number }
/** Что нужно, чтобы отдать файл. */
export interface AttachmentFile { id: string; storageKey: string; fileName: string; kind: AttachmentKind; sizeBytes: number }
