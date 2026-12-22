'use client';
/** Серверы клиента (change add-manual-provisioning): загрузка, ход заказа, подписи типа и характеристик. */
import Link from 'next/link';
import { CodeLine, OrderProgress, StatusPill, Table, Td, Th, Tr } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE, ayon } from './api';
import { tjDate } from './billing';

export const loadServices = () => ayon('GET /v1/services', {});
export const loadService = (id: string) => ayon('GET /v1/services/:id', { params: { id } });
export const revealPassword = async (id: string) => (await ayon('POST /v1/services/:id/credentials/reveal', { params: { id } })).password ?? '';
export type ServiceItem = Awaited<ReturnType<typeof loadServices>>[number];
export type Service = Awaited<ReturnType<typeof loadService>>;

/** Telegram поддержки для «Написать инженеру» (решение владельца ITFORCE-423); нет адреса — нет кнопки. */
export const SUPPORT_TELEGRAM_URL = process.env.NEXT_PUBLIC_SUPPORT_TELEGRAM_URL || null;

/** Клиенту «ожидает выдачи» и «устанавливается» — одно и то же: «Устанавливается» (spec: после оплаты клиент видит «Устанавливается»). */
export const clientStatus = (s: ServiceItem['status']) => (s === 'pending' ? 'provisioning' : s);
export const inProgress = (s: ServiceItem) => s.progress !== null;

export const kindLabel = (k: ServiceItem['kind']) => at(k === 'vps' ? 'kindVps' : k === 'dedicated' ? 'kindDedicated' : 'kindDomain', LOCALE);

export function specsText(p: ServiceItem['plan']): string {
  const s = p.specs;
  if (s.cpu !== undefined) return at('specsVps', LOCALE, { cpu: String(s.cpu), ram: String(s.ramGb ?? '—'), disk: String(s.diskGb ?? '—') });
  if (s.cpuModel) return at('specsDedicated', LOCALE, { cpu: s.cpuModel, ram: String(s.ramGb ?? '—') });
  return '';
}

/** 16:09 по времени Душанбе. */
export const tjTime = (iso: string) => new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dushanbe' }).format(new Date(iso));

/** «Доступ появится примерно к 16:09» (с датой, если не сегодня) или «Готовим дольше обычного…». */
export function etaText(s: ServiceItem, now = new Date()): string | null {
  const due = s.progress?.dueAt;
  if (s.status === 'failed' || (due && new Date(due) < now)) return at('lateText', LOCALE);
  if (!due) return null;
  return tjDate(due) === tjDate(now.toISOString())
    ? at('etaText', LOCALE, { time: tjTime(due) })
    : at('etaTextDate', LOCALE, { time: tjTime(due), date: tjDate(due) });
}

/** «Заказ → Оплата → Установка → Доступ»: оплачен — текущий шаг «Установка», иначе «Оплата». */
export function ServiceProgress({ service }: { service: ServiceItem }) {
  const paid = !!service.progress?.paidAt;
  const steps = [at('stepOrder', LOCALE), at('stepPayment', LOCALE), at('stepInstall', LOCALE), at('stepAccess', LOCALE)];
  return <OrderProgress steps={steps} current={paid ? 2 : 1} />;
}

/** Таблица серверов для «Обзора» и «Серверов» (артборд F-VPSList). IP — с копированием; пароля в списке нет. */
export function ServicesTable({ items }: { items: ServiceItem[] }) {
  return (
    <Table minWidth={720}>
      <thead>
        <Tr>
          <Th>{at('colName', LOCALE)}</Th>
          <Th>{at('colType', LOCALE)}</Th>
          <Th>{at('colPlan', LOCALE)}</Th>
          <Th>{at('colRegion', LOCALE)}</Th>
          <Th>{at('colStatus', LOCALE)}</Th>
          <Th>{at('colIp', LOCALE)}</Th>
        </Tr>
      </thead>
      <tbody>
        {items.map((s) => (
          <Tr key={s.id}>
            <Td><Link href={`/servers/${s.id}`} className="whitespace-nowrap font-semibold text-brand hover:underline">{s.name}</Link></Td>
            <Td>{kindLabel(s.kind)}</Td>
            <Td>{s.plan.name}<span className="block whitespace-nowrap text-sm text-muted">{specsText(s.plan)}</span></Td>
            <Td>{s.region?.name ?? '—'}</Td>
            <Td><StatusPill kind="service" status={clientStatus(s.status)} locale={LOCALE} /></Td>
            <Td>{s.ipv4 ? <CodeLine code={s.ipv4} /> : '—'}</Td>
          </Tr>
        ))}
      </tbody>
    </Table>
  );
}

/** Карточки «Требует внимания»: серверы, которые ещё готовятся. */
export function AttentionList({ items }: { items: ServiceItem[] }) {
  return (
    <div className="flex flex-col gap-3">
      {items.map((s) => (
        <Link key={s.id} href={`/servers/${s.id}`} className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4 hover:shadow-raised">
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-ink">{s.name}<span className="block text-sm font-normal text-muted">{at('serverOrderLine', LOCALE, { n: String(s.progress?.orderNumber ?? ''), plan: s.plan.name })}</span></span>
            <StatusPill kind="service" status={clientStatus(s.status)} locale={LOCALE} />
          </span>
          <ServiceProgress service={s} />
          {etaText(s) && <span className="text-base text-body">{etaText(s)}</span>}
        </Link>
      ))}
    </div>
  );
}
