import { randomInt } from 'node:crypto';
import { BACKUP_CODES } from '@ayon/types';

// ---- Резервные коды (change add-2fa, spec two-factor → Backup codes issued on enable)

const LEN = BACKUP_CODES.groupLength * 2;

/** 10 кодов вида «k7m2p-x9q4r» из алфавита без похожих знаков (нет 0/o, 1/l/i). */
export function generateBackupCodes(): string[] {
  const one = () => Array.from({ length: LEN }, () => BACKUP_CODES.alphabet[randomInt(BACKUP_CODES.alphabet.length)]).join('');
  const set = new Set<string>();
  while (set.size < BACKUP_CODES.count) set.add(one());
  return [...set].map(formatBackupCode);
}

export function formatBackupCode(normalized: string): string {
  return `${normalized.slice(0, BACKUP_CODES.groupLength)}-${normalized.slice(BACKUP_CODES.groupLength)}`;
}

/** Ввод человека → 10 знаков без дефиса и пробелов в нижнем регистре; не похоже на резервный код → null. */
export function normalizeBackupCode(input: string): string | null {
  const s = input.toLowerCase().replace(/[\s-]/g, '');
  if (s.length !== LEN) return null;
  return [...s].every((c) => BACKUP_CODES.alphabet.includes(c)) ? s : null;
}

/** На шаге «Код» одно поле: 6 цифр — код из приложения, иначе — резервный код. */
export function secondFactorKind(input: string): 'app' | 'backup' {
  return /^\d{6}$/.test(input.replace(/\s/g, '')) ? 'app' : 'backup';
}
