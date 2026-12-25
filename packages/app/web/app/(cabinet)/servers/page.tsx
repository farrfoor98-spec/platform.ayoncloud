'use client';
/**
 * «Серверы» (артборд F-VPSList; change add-manual-provisioning, spec service-provisioning «Client services list»).
 * VPS и выделенные серверы вместе (решение владельца ITFORCE-423); домены — своим разделом в add-domain-ordering.
 */
import Link from 'next/link';
import { Breadcrumbs, Callout, EmptyState, PageBody, PageHeader, Panel, Section, buttonClasses } from '@ayon/ui';
import { at } from '@ayon/dictionary';
import { LOCALE } from '../../_lib/api';
import { useLoad } from '../../_lib/billing';
import { ServicesTable, loadServices } from '../../_lib/services';

export default function ServersPage() {
  const { data, error } = useLoad(loadServices, []);
  const servers = data?.filter((s) => s.kind !== 'domain');
  return (
    <PageBody>
      <Breadcrumbs locale={LOCALE} items={[{ label: at('serversTitle', LOCALE) }]} />
      <PageHeader title={at('serversTitle', LOCALE)} subtitle={at('serversLead', LOCALE)}
        actions={<Link href="/order" className={buttonClasses({ size: 'sm' })}>{at('newServer', LOCALE)}</Link>} />
      {error && <Callout tone="bad">{error.message}</Callout>}
      {servers && servers.length === 0 && (
        <Section><Panel>
          <EmptyState title={at('servicesEmpty', LOCALE)} action={<Link href="/order/vps" className={buttonClasses({ size: 'sm' })}>{at('newVps', LOCALE)}</Link>}>
            {at('servicesEmptyLead', LOCALE)}
          </EmptyState>
        </Panel></Section>
      )}
      {servers && servers.length > 0 && <Section><ServicesTable items={servers} /></Section>}
    </PageBody>
  );
}
