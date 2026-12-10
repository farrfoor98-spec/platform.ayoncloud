import type { PayeeDto } from '@ayon/schema';

/** Реквизиты AYON на счёте — переменные COMPANY_* (change add-manual-billing, решение 9). */
const KEYS = {
  name: 'COMPANY_NAME', taxId: 'COMPANY_TAX_ID', address: 'COMPANY_ADDRESS',
  bank: 'COMPANY_BANK', bankBic: 'COMPANY_BANK_BIC', account: 'COMPANY_ACCOUNT',
} as const satisfies Record<keyof Omit<PayeeDto, 'sample'>, string>;

/** Образцы для локального стенда и staging, пока настоящие реквизиты не вписаны в env. */
const SAMPLE: Omit<PayeeDto, 'sample'> = {
  name: 'ОБРАЗЕЦ — ООО «AYON»', taxId: '000000000', address: 'ОБРАЗЕЦ — г. Душанбе',
  bank: 'ОБРАЗЕЦ — банк', bankBic: '000000000', account: '00000000000000000000',
};

/**
 * Все COMPANY_* заданы — настоящие реквизиты. Не заданы: в production API не стартует,
 * иначе — образцы с пометкой «ОБРАЗЕЦ» (sample: true), чтобы staging работал до заполнения env.
 */
export function payeeFromEnv(env: NodeJS.ProcessEnv = process.env): PayeeDto {
  const missing = Object.values(KEYS).filter((k) => !env[k]?.trim());
  if (!missing.length) {
    return { ...(Object.fromEntries(Object.entries(KEYS).map(([f, k]) => [f, env[k]!.trim()])) as Omit<PayeeDto, 'sample'>), sample: false };
  }
  if (env.NODE_ENV === 'production') throw new Error(`Нет реквизитов для счетов: ${missing.join(', ')}`);
  return { ...SAMPLE, sample: true };
}
