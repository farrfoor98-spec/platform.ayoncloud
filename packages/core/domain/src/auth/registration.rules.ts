// ---- Данные регистрации

export const MIN_CLIENT_AGE = 18;

export function ageOn(birthDate: Date, now: Date): number {
  let age = now.getUTCFullYear() - birthDate.getUTCFullYear();
  const m = now.getUTCMonth() - birthDate.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < birthDate.getUTCDate())) age--;
  return age;
}

export function isValidTaxId(v: string): boolean {
  return /^\d{9}$/.test(v.trim());
}

export function normalizeEmail(v: string): string {
  return v.trim().toLowerCase();
}

/** Кириллические буквы, неотличимые на вид от латинских: в русской раскладке номер паспорта набирают ими. */
const LOOKALIKE: Record<string, string> = { А: 'A', В: 'B', С: 'C', Е: 'E', Н: 'H', К: 'K', М: 'M', О: 'O', Р: 'P', Т: 'T', Х: 'X' };

/** «а 01234567» → «A01234567». */
export function normalizePassportNumber(v: string): string {
  return v.replace(/\s+/g, '').toUpperCase().replace(/^[АВСЕНКМОРТХ]/, (c) => LOOKALIKE[c]!);
}

/** Паспорт: 9 цифр или буква и 8 цифр (ранние серии). */
export function isValidPassportNumber(v: string): boolean {
  return /^(\d{9}|[A-Z]\d{8})$/.test(normalizePassportNumber(v));
}
