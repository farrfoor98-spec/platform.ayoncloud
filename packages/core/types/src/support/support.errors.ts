import { z } from 'zod';

/** Коды ошибок поддержки (change add-support-tickets). Текст для человека — в @ayon/dictionary (supportErrorText). */
export const SupportErrorCode = z.enum([
  'ticket_not_found',
  'ticket_closed',
  'ticket_service_invalid',
  'ticket_subject_length',
  'ticket_text_length',
  'attachment_too_large',
  'attachment_type',
  'attachment_invalid',
  'attachment_limit',
  'attachment_not_found',
  'attachment_link_expired',
  'assignee_invalid',
]);
export type SupportErrorCode = z.infer<typeof SupportErrorCode>;
