import type { Role } from '@ayon/types';

/**
 * Что сотрудник видит в «Клиентах» (change add-admin-clients, spec admin-clients → Phone/Bank details visibility by role).
 * Маскирует сервер: полный номер и реквизиты уходят только из показа с записью в аудит.
 */

/** «+992901234567» → «+992 90 *** ** 67». Номер не из Таджикистана — только последние 2 цифры. */
export function maskPhoneForStaff(phone: string): string {
  const m = /^\+992(\d{2})\d{5}(\d{2})$/.exec(phone);
  if (m) return `+992 ${m[1]} *** ** ${m[2]}`;
  return phone.length > 2 ? `*** ${phone.slice(-2)}` : '***';
}

/** «+992901234567» → «+992 90 123 45 67» — так показывается полный номер после «Показать». */
export function formatPhone(phone: string): string {
  const m = /^\+992(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(phone);
  return m ? `+992 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : phone;
}

/** Кнопка «Показать» у телефона: бухгалтер и администратор. Инженер и модератор видят только маску. */
export function canRevealContacts(role: Role): boolean {
  return role === 'accountant' || role === 'admin';
}

/** Блок банковских реквизитов в карточке: бухгалтер и администратор. */
export function canSeeBankDetails(role: Role): boolean {
  return role === 'accountant' || role === 'admin';
}

/** Ограничить и снять ограничение аккаунта может только администратор. */
export function canRestrictAccount(role: Role): boolean {
  return role === 'admin';
}
