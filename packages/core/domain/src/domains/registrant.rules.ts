/**
 * Данные владельца домена (spec domains → Registrant data; design, решение 7).
 * Частное лицо — ФИО, телефон, паспорт; компания — название, ИНН, юридический адрес. Адрес частного лица не нужен.
 */
import type { RegistrantField } from '@ayon/types';

export interface PassportData { passportNumber: string; issuedBy?: string; issuedAt: string; birthDate: string }

export interface RegistrantSource {
  kind: 'person' | 'company';
  name: string;
  taxId: string | null;
  legalAddress: string | null;
  /** Владелец аккаунта: ФИО и телефон из users. */
  ownerFullName: string | null;
  ownerPhone: string | null;
  passport: PassportData | null;
}

export type RegistrantContact =
  | { kind: 'person'; fullName: string; phone: string; passport: PassportData }
  | { kind: 'company'; name: string; taxId: string; legalAddress: string; contactName: string | null; phone: string | null };

const filled = (s: string | null | undefined): s is string => !!s && s.trim().length > 0;

/** Контакт для реестра или список пропущенных полей в порядке, в котором клиент их увидит. */
export function registrantContact(src: RegistrantSource): { ok: true; contact: RegistrantContact } | { ok: false; missing: RegistrantField[] } {
  const missing: RegistrantField[] = [];
  if (src.kind === 'company') {
    if (!filled(src.taxId)) missing.push('tax_id');
    if (!filled(src.legalAddress)) missing.push('legal_address');
    if (missing.length) return { ok: false, missing };
    return {
      ok: true,
      contact: { kind: 'company', name: src.name, taxId: src.taxId!.trim(), legalAddress: src.legalAddress!.trim(), contactName: src.ownerFullName, phone: src.ownerPhone },
    };
  }
  if (!filled(src.ownerFullName)) missing.push('full_name');
  if (!filled(src.ownerPhone)) missing.push('phone');
  if (!src.passport || !filled(src.passport.passportNumber)) missing.push('passport');
  if (missing.length) return { ok: false, missing };
  return { ok: true, contact: { kind: 'person', fullName: src.ownerFullName!.trim(), phone: src.ownerPhone!, passport: src.passport! } };
}
