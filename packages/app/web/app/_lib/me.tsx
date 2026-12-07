'use client';
/** Профиль вошедшего клиента для страниц кабинета. */
import { createContext, useContext } from 'react';
import { ayon } from './api';

export const loadMe = () => ayon('GET /v1/auth/me', {});
export type Me = Awaited<ReturnType<typeof loadMe>>;
export const MeContext = createContext<{ me: Me; reload: () => Promise<void> } | null>(null);
export function useMe() {
  const v = useContext(MeContext);
  if (!v) throw new Error('useMe outside cabinet');
  return v;
}
