'use client';
/** Профиль вошедшего сотрудника для страниц админки. */
import { createContext, useContext } from 'react';
import { ayon } from './api';

export const loadMe = () => ayon('GET /v1/admin/auth/me', {});
export type Me = Awaited<ReturnType<typeof loadMe>>;
export const MeContext = createContext<Me | null>(null);
export function useMe(): Me {
  const v = useContext(MeContext);
  if (!v) throw new Error('useMe outside admin panel');
  return v;
}
