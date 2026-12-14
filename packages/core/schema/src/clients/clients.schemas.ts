import { z } from 'zod';
import { AccountKind, AccountReviewStatus, InvoiceKind, InvoiceStatus, RESTRICT_REASON_MAX, ServiceStatus, TicketStatus } from '@ayon/types';

// ---- «Клиенты» в админке (change add-admin-clients, spec admin-clients). Суммы — целые дирамы.

export const ClientSearchQuery = z.object({ q: z.string().max(200).default('') });

export const ClientListItemDto = z.object({
  id: z.string().uuid(), kind: AccountKind, name: z.string(), taxId: z.string().nullable(), reviewStatus: AccountReviewStatus,
  services: z.number().int(), paidYear: z.number().int(), balance: z.number().int(), debt: z.number().int(), restricted: z.boolean(),
});

/** Телефон участника — только с маской («+992 90 *** ** 67»); полный — POST …/reveal. */
export const ClientMemberDto = z.object({
  id: z.string().uuid(), fullName: z.string(), email: z.string(), phoneMasked: z.string().nullable(),
  memberRole: z.enum(['owner', 'member', 'billing']), totpEnabled: z.boolean(), blocked: z.boolean(),
});

export const ClientCardDto = ClientListItemDto.extend({
  legalAddress: z.string().nullable(),
  /** null — роли не положено видеть реквизиты (инженер, модератор); иначе — заполнены ли они. */
  hasBankDetails: z.boolean().nullable(),
  restriction: z.object({ reason: z.string(), at: z.coerce.date(), by: z.string().nullable() }).nullable(),
  members: z.array(ClientMemberDto),
  serviceList: z.array(z.object({ id: z.string().uuid(), kind: z.enum(['vps', 'dedicated', 'domain']), name: z.string(), status: ServiceStatus, createdAt: z.coerce.date() })),
  invoices: z.array(z.object({ id: z.string().uuid(), number: z.number().int(), label: z.string(), kind: InvoiceKind, status: InvoiceStatus, total: z.number().int(), createdAt: z.coerce.date() })),
  tickets: z.array(z.object({ number: z.number().int(), subject: z.string(), status: TicketStatus, updatedAt: z.coerce.date() })),
});

export const ClientAuditEntryDto = z.object({ id: z.string().uuid(), action: z.string(), actor: z.string().nullable(), createdAt: z.coerce.date() });

export const ClientRevealBody = z.discriminatedUnion('field', [
  z.object({ field: z.literal('phone'), userId: z.string().uuid() }),
  z.object({ field: z.literal('bank') }),
]);
export const ClientRevealDto = z.object({
  phone: z.string().nullable().optional(),
  bank: z.object({ bankName: z.string(), bic: z.string(), account: z.string(), corrAccount: z.string().nullable().optional() }).optional(),
});

/** Длина причины проверяется правилом restrictReason (3–300 после обрезки); здесь — только верхний предел тела. */
export const RestrictAccountBody = z.object({ reason: z.string().max(RESTRICT_REASON_MAX * 4) });
