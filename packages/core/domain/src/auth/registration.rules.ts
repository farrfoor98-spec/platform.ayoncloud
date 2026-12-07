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
