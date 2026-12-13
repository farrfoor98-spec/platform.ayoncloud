/**
 * Данные профиля и реквизиты (change add-account-profile, spec account-profile). Чистые проверки без базы.
 * Ответ — код ошибки по каждому полю (тексты — @ayon/dictionary), пустой объект — всё верно.
 */
import { isValidTaxId } from '../auth/registration.rules';

export const PROFILE_LIMITS = { fullName: 200, companyName: 200, legalAddress: 300, bankField: 100 } as const;

export interface BankDetails { bankName: string; bic: string; account: string; corrAccount?: string | null }
export interface CompanyDetails { name: string; taxId: string; legalAddress: string }

type FieldErrors = Record<string, 'field_required' | 'tax_id_invalid'>;

const filled = (v: string | null | undefined, max: number) => { const t = (v ?? '').trim(); return !!t && [...t].length <= max; };

/** ФИО в «Личных данных»: непустое, до 200 символов. */
export function checkFullName(fullName: string | undefined | null): FieldErrors {
  return filled(fullName, PROFILE_LIMITS.fullName) ? {} : { fullName: 'field_required' };
}

/** Название, ИНН (9 цифр, как при регистрации) и юридический адрес компании; prefix — путь поля в форме. */
export function checkCompanyDetails(c: Partial<CompanyDetails>, prefix = ''): FieldErrors {
  const f: FieldErrors = {};
  if (!filled(c.name, PROFILE_LIMITS.companyName)) f[`${prefix}name`] = 'field_required';
  if (!(c.taxId ?? '').trim()) f[`${prefix}taxId`] = 'field_required';
  else if (!isValidTaxId(c.taxId!)) f[`${prefix}taxId`] = 'tax_id_invalid';
  if (!filled(c.legalAddress, PROFILE_LIMITS.legalAddress)) f[`${prefix}legalAddress`] = 'field_required';
  return f;
}

/** Банковские реквизиты: банк, БИК и расчётный счёт обязательны; формат БИК и счёта пока не проверяем (design → Open Questions). */
export function checkBankDetails(b: Partial<BankDetails>, prefix = 'bank.'): FieldErrors {
  const f: FieldErrors = {};
  for (const k of ['bankName', 'bic', 'account'] as const) if (!filled(b[k], PROFILE_LIMITS.bankField)) f[`${prefix}${k}`] = 'field_required';
  const corr = (b.corrAccount ?? '').trim();
  if (corr && [...corr].length > PROFILE_LIMITS.bankField) f[`${prefix}corrAccount`] = 'field_required';
  return f;
}

/** Обрезанные реквизиты для хранения; пустой корр. счёт — null. */
export function normalizeBankDetails(b: BankDetails): BankDetails {
  return { bankName: b.bankName.trim(), bic: b.bic.trim(), account: b.account.trim(), corrAccount: (b.corrAccount ?? '').trim() || null };
}

/** Изменились ли проверяемые модератором данные компании (сравнение после обрезки пробелов). */
export function companyDetailsChanged(before: Partial<CompanyDetails>, after: Partial<CompanyDetails>): boolean {
  return (['name', 'taxId', 'legalAddress'] as const).some((k) => after[k] !== undefined && (after[k] ?? '').trim() !== (before[k] ?? '').trim());
}
