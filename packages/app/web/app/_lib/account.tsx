'use client';
/**
 * Выбранный аккаунт кабинета (design add-account-profile, решение 6): id хранится в localStorage `ayon.account`.
 * Если сохранённого id нет среди аккаунтов пользователя — берётся первый.
 */
import { createContext, useContext } from 'react';
import type { Me } from './me';

export type Account = Me['accounts'][number];
const KEY = 'ayon.account';

export function pickAccountId(accounts: Account[]): string | undefined {
  let saved: string | null = null;
  try { saved = localStorage.getItem(KEY); } catch { /* приватный режим */ }
  return accounts.find((a) => a.id === saved)?.id ?? accounts[0]?.id;
}
export function rememberAccountId(id: string) {
  try { localStorage.setItem(KEY, id); } catch { /* приватный режим */ }
}

export const AccountContext = createContext<{ account: Account | undefined; switchTo: (id: string) => Promise<void> } | null>(null);
export function useAccount() {
  const v = useContext(AccountContext);
  if (!v) throw new Error('useAccount outside cabinet');
  return v;
}

/** Аккаунт ограничен администратором (spec admin-clients → Restricted account for the client): заказ и показ пароля недоступны. */
export function useRestricted(): boolean {
  return useAccount().account?.blockedReason != null;
}
