'use client';
/**
 * Страница сервера (артборд F-Service; change add-manual-provisioning, spec service-provisioning).
 * Готовится — ход заказа вместо доступа. Работает — вкладка «Доступ»: IP, логин, порт, команда ssh, пароль по «Показать» (каждый показ — в аудит).
 * Кнопки управления — только из capabilities провайдера; у ручного их нет, есть «Написать инженеру».
 */
import type { ReactNode } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Breadcrumbs, Button, Callout, CodeLine, DataRow, EmptyState, Money, PageBody, PageHeader, Panel, SecretField, Section, StatusPill, Tabs, buttonClasses } from '@ayon/ui';
import { at, authError } from '@ayon/dictionary';
import { LOCALE } from '../../../_lib/api';
import { tjDate, useLoad } from '../../../_lib/billing';
import { useRestricted } from '../../../_lib/account';
import { SUPPORT_TELEGRAM_URL, ServiceProgress, clientStatus, etaText, kindLabel, loadService, revealPassword, specsText, type Service } from '../../../_lib/services';

export default function ServerPage() {
  const { id } = useParams<{ id: string }>();
  const { data: s, error } = useLoad(() => loadService(id), [id]);
  const crumbs = [{ label: at('serversTitle', LOCALE), href: '/servers' }, { label: s?.name ?? '…' }];
  if (error) {
    return (
      <PageBody>
        <Breadcrumbs locale={LOCALE} items={crumbs} />
        {error.status === 404
          ? <Panel><EmptyState title={at('serverNotFound', LOCALE)} action={<Link href="/servers" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>{at('allServers', LOCALE)}</Link>} /></Panel>
          : <Callout tone="bad">{error.message}</Callout>}
      </PageBody>
    );
  }
  if (!s) return null;
  const preparing = s.progress !== null;
  return (
    <PageBody>
      <Breadcrumbs locale={LOCALE} items={crumbs} />
      <PageHeader title={s.name} subtitle={`${kindLabel(s.kind)} · ${s.plan.name}${s.region ? ` · ${s.region.name}` : ''}`}
        actions={<StatusPill kind="service" status={clientStatus(s.status)} locale={LOCALE} />} />
      {preparing && (
        <Section title={at('attentionTitle', LOCALE)}>
          <Panel className="gap-3">
            <ServiceProgress service={s} />
            {etaText(s) && <p className="text-base">{etaText(s)}</p>}
          </Panel>
        </Section>
      )}
      <Tabs label={s.name} items={[
        { value: 'overview', label: at('tabOverview', LOCALE), content: <Overview s={s} /> },
        { value: 'access', label: at('tabAccess', LOCALE), content: <Access s={s} /> },
      ]} />
      <Actions s={s} />
    </PageBody>
  );
}

function Overview({ s }: { s: Service }) {
  return (
    <Section><Panel className="gap-0 py-1.5">
      <DataRow label={at('colPlan', LOCALE)}><span className="text-right">{s.plan.name}<span className="block text-sm text-muted">{specsText(s.plan)}</span></span></DataRow>
      {s.region && <DataRow label={at('colRegion', LOCALE)}>{s.region.name}</DataRow>}
      {s.osName && <DataRow label={at('osLabel', LOCALE)}>{s.osName}</DataRow>}
      {s.addons.length > 0 && <DataRow label={at('addonsLabel', LOCALE)}><span className="text-right">{s.addons.join(', ')}</span></DataRow>}
      {s.ipv4 && <DataRow label={at('colIp', LOCALE)}>{s.ipv4}</DataRow>}
      {s.periodMonths && <DataRow label={at('periodLabel', LOCALE)}>{at('monthsShort', LOCALE, { n: String(s.periodMonths) })}</DataRow>}
      {s.paidUntil && <DataRow label={at('paidUntilLabel', LOCALE)}>{tjDate(s.paidUntil)}</DataRow>}
      {s.renewPrice !== null && <DataRow label={at('renewLabel', LOCALE)}><span><Money dirams={s.renewPrice} locale={LOCALE} /><span className="text-muted">{at('perMonth', LOCALE)}</span></span></DataRow>}
    </Panel></Section>
  );
}

function Access({ s }: { s: Service }) {
  const restricted = useRestricted();
  if (!s.access || !s.ipv4) return <Section><Panel><EmptyState title={at('accessPending', LOCALE)} /></Panel></Section>;
  const port = s.access.sshPort === 22 ? '' : ` -p ${s.access.sshPort}`;
  return (
    <Section><Panel>
      <dl className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(140px,1fr))]">
        <AccessItem label={at('colIp', LOCALE)}>{s.ipv4}</AccessItem>
        <AccessItem label={at('loginLabel', LOCALE)}>{s.access.username}</AccessItem>
        <AccessItem label={at('portLabel', LOCALE)}>{s.access.sshPort}</AccessItem>
      </dl>
      <div className="grid gap-2">
        <span className="text-sm text-muted">{at('sshCommand', LOCALE)}</span>
        <CodeLine code={`ssh ${s.access.username}@${s.ipv4}${port}`} />
      </div>
      {restricted
        ? <Callout tone="bad">{authError('account_blocked', LOCALE)}</Callout>
        : <SecretField label={at('passwordLabel', LOCALE)} onReveal={() => revealPassword(s.id)} warning={at('revealWarning', LOCALE)} />}
    </Panel></Section>
  );
}

const AccessItem = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex flex-col gap-1"><dt className="text-sm text-muted">{label}</dt><dd className="break-all font-mono text-lg text-ink">{children}</dd></div>
);

/** Только то, что умеет провайдер (spec «Actions follow provider capabilities»). Сами действия появятся с Proxmox. */
function Actions({ s }: { s: Service }) {
  const caps = new Set(s.capabilities);
  const buttons = [
    caps.has('power') && <Button key="power" variant="secondary" size="sm" disabled>{at('actionReboot', LOCALE)}</Button>,
    caps.has('reinstall') && <Button key="reinstall" variant="secondary" size="sm" disabled>{at('actionReinstall', LOCALE)}</Button>,
    caps.has('console') && <Button key="console" variant="secondary" size="sm" disabled>{at('actionConsole', LOCALE)}</Button>,
  ].filter(Boolean);
  if (s.status !== 'active') return null;
  return (
    <Section title={at('serverActions', LOCALE)}>
      <Panel className="gap-3">
        {buttons.length > 0 ? <div className="flex flex-wrap gap-2">{buttons}</div> : <p className="text-base text-muted">{at('manualServerNote', LOCALE)}</p>}
        {buttons.length === 0 && SUPPORT_TELEGRAM_URL && (
          <div><a href={SUPPORT_TELEGRAM_URL} target="_blank" rel="noopener noreferrer" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>{at('writeEngineer', LOCALE)}</a></div>
        )}
      </Panel>
    </Section>
  );
}
