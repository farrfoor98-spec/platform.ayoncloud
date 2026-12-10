'use client';
/** Счета и оплата в кабинете (change add-manual-billing): загрузка счетов, даты по времени Душанбе, ссылка на PDF. */
import { useCallback, useEffect, useState } from 'react';
import { API_URL, ayon, formError } from './api';

export const loadInvoices = () => ayon('GET /v1/invoices', {});
export const loadInvoice = (id: string) => ayon('GET /v1/invoices/:id', { params: { id } });
export type Invoices = Awaited<ReturnType<typeof loadInvoices>>;
export type Invoice = Awaited<ReturnType<typeof loadInvoice>>;

/** Загрузка с повтором: data — ответ, error — текст ошибки, status — HTTP-код ошибки (404 — счёт не найден). */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<{ message: string; status: number } | null>(null);
  const run = useCallback(load, deps);
  useEffect(() => {
    let alive = true;
    setError(null);
    run().then((d) => { if (alive) setData(d); }, (e) => { if (alive) setError(formError(e)); });
    return () => { alive = false; };
  }, [run]);
  return { data, error };
}

/** 13.12.2026 по времени Душанбе. */
export function tjDate(iso: string): string {
  return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Dushanbe' }).format(new Date(iso));
}

/** PDF отдаёт API по cookie сессии (GET без заголовка X-Requested-With разрешён). */
export const invoicePdfUrl = (id: string) => `${API_URL}/v1/invoices/${encodeURIComponent(id)}/pdf`;
