import type { BankDetails } from '@ayon/domain';
import type { AccountKind, AccountReviewStatus, InvoiceKind, InvoiceStatus, Role, ServiceStatus, TicketStatus } from '@ayon/types';

/** Строка списка «Клиенты» (change add-admin-clients). Суммы — дирамы. */
export interface ClientListItem {
  id: string;
  kind: AccountKind;
  name: string;
  taxId: string | null;
  reviewStatus: AccountReviewStatus;
  services: number;
  paidYear: number;
  balance: number;
  debt: number;
  restricted: boolean;
}

export interface ClientMember {
  id: string;
  fullName: string;
  email: string;
  /** Всегда с маской: «+992 90 *** ** 67». Полный номер — только revealPhone с аудитом. */
  phoneMasked: string | null;
  memberRole: 'owner' | 'member' | 'billing';
  totpEnabled: boolean;
  blocked: boolean;
}

export interface ClientRestriction { reason: string; at: Date; by: string | null }

export interface ClientCard extends ClientListItem {
  legalAddress: string | null;
  /** null — роль не видит реквизиты; true/false — заполнены ли они (сами реквизиты — revealBank). */
  hasBankDetails: boolean | null;
  restriction: ClientRestriction | null;
  members: ClientMember[];
  serviceList: { id: string; kind: 'vps' | 'dedicated' | 'domain'; name: string; status: ServiceStatus; createdAt: Date }[];
  invoices: { id: string; number: number; label: string; kind: InvoiceKind; status: InvoiceStatus; total: number; createdAt: Date }[];
  tickets: { number: number; subject: string; status: TicketStatus; updatedAt: Date }[];
}

export interface ClientAuditEntry { id: string; action: string; actor: string | null; createdAt: Date }

export interface ClientActor { id: string; role: Role }

export type ClientBankDetails = BankDetails;
