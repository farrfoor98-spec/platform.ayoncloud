import { z } from 'zod';
import { IdParams } from '../shared/shared.schemas';
import {
  AttachmentUploadBody, AttachmentUrlDto, ClientTicketDto, ClientTicketListItemDto, CreateTicketBody, StaffQueueItemDto, StaffTicketDto,
  StaffTicketMessageBody, StaffTicketPatchBody, TicketAssigneeDto, TicketAttachmentDto, TicketCreatedDto, TicketMessageBody, TicketNumberParams, TicketQueueQuery,
} from './support.schemas';

/**
 * Маршруты области: схемы запросов и ответов. Объединяются в ApiSchemas (src/index.ts).
 * Скачивание файла (GET /v1/attachments/:id/download) — не JSON, в карту не входит: браузер открывает ссылку из …/url.
 */
export const supportRoutes = {
  'GET /v1/tickets': { response: z.array(ClientTicketListItemDto) },
  'POST /v1/tickets': { body: CreateTicketBody, response: TicketCreatedDto },
  'GET /v1/tickets/:number': { params: TicketNumberParams, response: ClientTicketDto },
  'POST /v1/tickets/:number/messages': { params: TicketNumberParams, body: TicketMessageBody, response: z.undefined() },
  'POST /v1/attachments': { body: AttachmentUploadBody, response: TicketAttachmentDto },
  'GET /v1/attachments/:id/url': { params: IdParams, response: AttachmentUrlDto },
  /** Сотрудник (engineer, admin). */
  'GET /v1/admin/tickets': { query: TicketQueueQuery, response: z.array(StaffQueueItemDto) },
  'GET /v1/admin/tickets/assignees': { response: z.array(TicketAssigneeDto) },
  'GET /v1/admin/tickets/:number': { params: TicketNumberParams, response: StaffTicketDto },
  'POST /v1/admin/tickets/:number/messages': { params: TicketNumberParams, body: StaffTicketMessageBody, response: z.undefined() },
  'PATCH /v1/admin/tickets/:number': { params: TicketNumberParams, body: StaffTicketPatchBody, response: z.undefined() },
} as const;
