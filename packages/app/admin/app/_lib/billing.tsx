'use client';
/** Списки «Платежи» и «Заказы» (change add-manual-billing): поиск, фильтр, «Показать ещё» по 50 строк. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { formError } from './api';

interface Page<T> { items: T[]; hasMore: boolean }

/** filters меняются — список заново с начала; more() — следующие 50 строк. */
export function usePagedList<T, F>(load: (filters: F, offset: number) => Promise<Page<T>>, filters: F) {
  const [items, setItems] = useState<T[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const seq = useRef(0);
  const key = JSON.stringify(filters);

  const fetchPage = useCallback(async (offset: number) => {
    const n = ++seq.current;
    setBusy(true); setError('');
    try {
      const r = await load(JSON.parse(key) as F, offset);
      if (n !== seq.current) return;
      setItems((prev) => (offset === 0 ? r.items : [...(prev ?? []), ...r.items]));
      setHasMore(r.hasMore);
    } catch (e) {
      if (n === seq.current) setError(formError(e).message);
    } finally {
      if (n === seq.current) setBusy(false);
    }
  }, [load, key]);

  useEffect(() => { void fetchPage(0); }, [fetchPage]);
  return { items, hasMore, busy, error, more: () => fetchPage(items?.length ?? 0), reload: () => fetchPage(0) };
}

/** 13.12.2026 по времени Душанбе. */
export function tjDate(iso: string): string {
  return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Dushanbe' }).format(new Date(iso));
}

/** «624,15» / «624.15» / «1 500» → дирамы; не число или ≤ 0 — null. */
export function parseSomoni(input: string): number | null {
  const s = input.replace(/[\s ]/g, '').replace(',', '.');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null;
  const d = Math.round(Number(s) * 100);
  return d > 0 ? d : null;
}

/** Дирамы → «624,15» для поля ввода. */
export const somoniInput = (dirams: number) => (dirams / 100).toFixed(2).replace('.', ',');
