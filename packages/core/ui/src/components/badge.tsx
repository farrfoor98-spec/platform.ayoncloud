import type { ReactNode } from 'react';
import type { InvoiceStatus, Locale, OrderStatus, PlanStatus, RegionStatus, ServiceStatus, TicketStatus } from '@ayon/types';
import { invoiceStatusLabel, orderStatusLabel, planStatusLabel, regionStatusLabel, serviceStatusLabel, ticketStatusLabel } from '@ayon/dictionary';
import { cn } from '../lib/cn.js';

export type Tone = 'ok' | 'work' | 'warn' | 'bad' | 'mute';

const toneClass: Record<Tone, string> = {
  ok: 'bg-ok-soft text-ok-ink',
  work: 'bg-work-soft text-work-ink',
  warn: 'bg-warn-soft text-warn-ink',
  bad: 'bg-bad-soft text-bad-ink',
  mute: 'bg-mute-soft text-mute-ink',
};
const dotClass: Record<Tone, string> = { ok: 'bg-ok-dot', work: 'bg-work-dot', warn: 'bg-warn-dot', bad: 'bg-bad-dot', mute: 'bg-mute-dot' };

/** Метка: цвет + точка + текст. Цвет никогда не единственный носитель смысла. */
export function Badge({ tone = 'mute', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold', toneClass[tone], className)}>
      <span aria-hidden className={cn('size-1.5 rounded-full', dotClass[tone])} />
      {children}
    </span>
  );
}

const serviceTone: Record<ServiceStatus, Tone> = { pending: 'mute', provisioning: 'work', active: 'ok', suspended: 'warn', terminated: 'mute', failed: 'bad' };
const orderTone: Record<OrderStatus, Tone> = { draft: 'mute', awaiting_payment: 'warn', paid: 'work', provisioning: 'work', completed: 'ok', cancelled: 'mute', refunded: 'mute' };
const regionTone: Record<RegionStatus, Tone> = { live: 'ok', build: 'work', plan: 'mute', off: 'mute' };
const planTone: Record<PlanStatus, Tone> = { on_sale: 'ok', on_request: 'warn', withdrawn: 'mute' };
const invoiceTone: Record<InvoiceStatus, Tone> = { open: 'warn', paid: 'ok', void: 'mute' };
/** Обращения (add-support-tickets): «Ждёт клиента» — жёлтым, чтобы клиент видел, что ход за ним. */
const ticketTone: Record<TicketStatus, Tone> = { new: 'work', in_progress: 'work', waiting_client: 'warn', resolved: 'ok' };

type StatusProps =
  | { kind: 'service'; status: ServiceStatus; locale?: Locale; className?: string }
  | { kind: 'order'; status: OrderStatus; locale?: Locale; className?: string }
  | { kind: 'region'; status: RegionStatus; locale?: Locale; className?: string }
  | { kind: 'plan'; status: PlanStatus; locale?: Locale; className?: string }
  | { kind: 'invoice'; status: InvoiceStatus; locale?: Locale; className?: string }
  | { kind: 'ticket'; status: TicketStatus; locale?: Locale; className?: string };

/** Статус услуги, заказа, региона, тарифа, счёта или обращения с подписью из @ayon/dictionary на языке интерфейса. */
export function StatusPill(p: StatusProps) {
  const locale = p.locale ?? 'ru';
  const [tone, text] =
    p.kind === 'service' ? [serviceTone[p.status], serviceStatusLabel[p.status][locale]]
    : p.kind === 'order' ? [orderTone[p.status], orderStatusLabel[p.status][locale]]
    : p.kind === 'region' ? [regionTone[p.status], regionStatusLabel[p.status][locale]]
    : p.kind === 'plan' ? [planTone[p.status], planStatusLabel[p.status][locale]]
    : p.kind === 'invoice' ? [invoiceTone[p.status], invoiceStatusLabel[p.status][locale]]
    : [ticketTone[p.status], ticketStatusLabel[p.status][locale]];
  return <Badge tone={tone} className={p.className}>{text}</Badge>;
}
