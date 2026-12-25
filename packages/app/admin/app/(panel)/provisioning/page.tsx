'use client';
/**
 * «Очередь выдачи» (артборд F-Admin; change add-manual-provisioning, spec service-provisioning).
 * Оплаченные серверы по сроку (2 часа от оплаты), просроченные — с меткой; в строке всё, что нужно собрать.
 * Видят и выдают доступ инженер и администратор. Пароль вводится здесь и больше нигде не показывается.
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Badge, Button, Callout, Dialog, EmptyState, Field, Input, PageBody, PageHeader, Panel, Section, StatusPill, Table, Td, Textarea, Th, Tr } from '@ayon/ui';
import { at, authError } from '@ayon/dictionary';
import { LOCALE, ayon, formError } from '../../_lib/api';
import { tjDate } from '../../_lib/billing';
import { useMe } from '../../_lib/me';
import { DomainTaskActions, DomainTaskDetails, ExpiredDomains, domainTaskTitle } from './domain-tasks';

const load = () => ayon('GET /v1/admin/provisioning-tasks', {});
type Task = Awaited<ReturnType<typeof load>>[number];

const tjTime = (iso: string) => new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dushanbe' }).format(new Date(iso));

function specs(p: Task['plan']): string {
  const s = p.specs;
  if (s.cpu !== undefined) return at('specsVps', LOCALE, { cpu: String(s.cpu), ram: String(s.ramGb ?? '—'), disk: String(s.diskGb ?? '—') });
  const disks = s.disks?.map((d) => `${d.sizeGb} ГБ ${d.type.toUpperCase()}`).join(' + ');
  return [s.cpuModel && at('specsDedicated', LOCALE, { cpu: s.cpuModel, ram: String(s.ramGb ?? '—') }), disks].filter(Boolean).join(' · ');
}

export default function ProvisioningQueuePage() {
  const me = useMe();
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const reload = useCallback(() => load().then((t) => { setTasks(t); setError(''); }, (e) => setError(formError(e).message)), []);
  useEffect(() => { void reload(); const t = setInterval(() => void reload(), 60_000); return () => clearInterval(t); }, [reload]);

  return (
    <PageBody>
      <PageHeader title={at('queueTitle', LOCALE)} subtitle={at('queueLead', LOCALE)} />
      {notice && <Callout tone="ok">{notice}</Callout>}
      {error && <Callout tone="bad">{error}</Callout>}
      {tasks && tasks.length === 0 && <Section><Panel><EmptyState title={at('queueEmpty', LOCALE)} /></Panel></Section>}
      {tasks && tasks.length > 0 && (
        <Section><Table minWidth={980}>
          <thead>
            <Tr>
              <Th>{at('colDeadline', LOCALE)}</Th>
              <Th>{at('colServer', LOCALE)}</Th>
              <Th>{at('colClient', LOCALE)}</Th>
              <Th>{at('colBuild', LOCALE)}</Th>
              <Th>{at('colStatus', LOCALE)}</Th>
              <Th />
            </Tr>
          </thead>
          <tbody>
            {tasks.map((t) => (
              <Tr key={t.id}>
                <Td>
                  {t.dueAt ? <span className="font-semibold">{tjTime(t.dueAt)}<span className="block text-sm font-normal text-muted">{tjDate(t.dueAt)}</span></span> : '—'}
                  {t.overdue && <div className="pt-1"><Badge tone="bad">{at('overdueBadge', LOCALE)}</Badge></div>}
                </Td>
                <Td className="font-semibold">{t.domain ? domainTaskTitle(t.domain) : t.service.name}<span className="block text-sm font-normal text-muted">{t.order ? at('orderNo', LOCALE, { n: String(t.order.number) }) : ''}</span></Td>
                <Td>{t.account.name}</Td>
                <Td>
                  {t.domain ? <DomainTaskDetails d={t.domain} /> : (
                    <>
                      <span className="font-semibold">{t.plan.name}</span> · {specs(t.plan)}
                      <span className="block text-sm text-muted">{[t.region?.name, t.osName, ...t.addons, t.order && at('monthsShort', LOCALE, { n: String(t.order.periodMonths) })].filter(Boolean).join(' · ')}</span>
                    </>
                  )}
                </Td>
                <Td>
                  <StatusPill kind="service" status={t.service.status} locale={LOCALE} />
                  {t.state === 'failed' && <span className="block pt-1 text-sm text-bad-ink">{at('providerError', LOCALE)}{t.lastError ? `: ${t.lastError}` : ''}</span>}
                </Td>
                <Td className="text-right">
                  {t.domain
                    ? <DomainTaskActions task={t} onDone={(n) => { setNotice(n); void reload(); }} />
                    : <IssueAccess task={t} onDone={(name) => { setNotice(at('accessIssued', LOCALE, { name })); void reload(); }} onGone={reload} />}
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table></Section>
      )}
      <ExpiredDomains isAdmin={me.role === 'admin'} onNotice={setNotice} />
    </PageBody>
  );
}

/** 16 символов без похожих (0/O, 1/l/I), из crypto.getRandomValues. */
function generatePassword(len = 16): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789-_!@#%';
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

/** Диалог «Выдать доступ»: IP, пользователь, порт, пароль (≥ 12, «Сгенерировать»), заметка. */
function IssueAccess({ task, onDone, onGone }: { task: Task; onDone: (name: string) => void; onGone: () => void }) {
  const empty = { ipv4: '', username: 'root', sshPort: '22', password: '', note: '' };
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<keyof typeof empty | 'form', string>>>({});
  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setV((p) => ({ ...p, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const port = Number(v.sshPort);
    const next: typeof errors = {};
    if (!IPV4.test(v.ipv4.trim())) next.ipv4 = at('ipInvalid', LOCALE);
    if (!v.username.trim()) next.username = authError('field_required', LOCALE);
    if (!Number.isInteger(port) || port < 1 || port > 65535) next.sshPort = at('portInvalid', LOCALE);
    if (v.password.length < 12) next.password = at('passwordMin', LOCALE);
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await ayon('POST /v1/admin/provisioning-tasks/:id/complete', {
        params: { id: task.id },
        body: { ipv4: v.ipv4.trim(), username: v.username.trim(), sshPort: port, password: v.password, ...(v.note.trim() ? { note: v.note.trim() } : {}) },
      });
      setOpen(false);
      setV(empty);
      onDone(task.service.name);
    } catch (err) {
      const f = formError(err);
      setErrors({ form: f.message, ipv4: f.fields.ipv4, username: f.fields.username, sshPort: f.fields.sshPort, password: f.fields.password });
      if (f.status === 409) onGone();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) setErrors({}); }}
      title={at('issueAccess', LOCALE)}
      description={at('issueAccessLead', LOCALE, { name: task.service.name, n: String(task.order?.number ?? '—'), client: task.account.name })}
      trigger={<Button size="sm">{at('issueAccess', LOCALE)}</Button>}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label={at('fieldIp', LOCALE)} error={errors.ipv4}>
          <Input inputMode="decimal" autoComplete="off" placeholder="203.0.113.24" value={v.ipv4} onChange={set('ipv4')} />
        </Field>
        <div className="grid grid-cols-[2fr_1fr] gap-3">
          <Field label={at('loginLabel', LOCALE)} error={errors.username}>
            <Input autoComplete="off" value={v.username} onChange={set('username')} />
          </Field>
          <Field label={at('portLabel', LOCALE)} error={errors.sshPort}>
            <Input inputMode="numeric" autoComplete="off" value={v.sshPort} onChange={set('sshPort')} />
          </Field>
        </div>
        <Field label={at('passwordLabel', LOCALE)} hint={at('passwordMin', LOCALE)} error={errors.password}>
          <Input autoComplete="new-password" spellCheck={false} className="font-mono" value={v.password} onChange={set('password')} />
        </Field>
        <div><Button type="button" variant="secondary" size="sm" onClick={() => setV((p) => ({ ...p, password: generatePassword() }))}>{at('generatePassword', LOCALE)}</Button></div>
        <Field label={at('fieldNote', LOCALE)}>
          <Textarea rows={2} maxLength={2000} value={v.note} onChange={set('note')} />
        </Field>
        {errors.form && <Callout tone="bad">{errors.form}</Callout>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => setOpen(false)}>{at('cancel', LOCALE)}</Button>
          <Button type="submit" loading={busy}>{at('issueAccessSubmit', LOCALE)}</Button>
        </div>
      </form>
    </Dialog>
  );
}
