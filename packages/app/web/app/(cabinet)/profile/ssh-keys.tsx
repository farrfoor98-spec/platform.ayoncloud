'use client';
/**
 * «SSH-ключи» выбранного аккаунта (spec account-profile → SSH key format, SSH key list): строка в «Безопасности»
 * и диалог со списком, добавлением и удалением. Список в диалоге — карточками: окно узкое при любой ширине экрана.
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiError } from '@ayon/sdk';
import { Button, Callout, CodeLine, DataRow, Dialog, Field, Input, Textarea } from '@ayon/ui';
import { at, authError } from '@ayon/dictionary';
import { LOCALE, ayon, formError } from '../../_lib/api';

const loadKeys = () => ayon('GET /v1/ssh-keys', {});
type Key = Awaited<ReturnType<typeof loadKeys>>[number];
const date = (d: Date) => new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium' }).format(d);

export function SshKeysRow() {
  const [keys, setKeys] = useState<Key[] | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try { setKeys(await loadKeys()); } catch (e) { setError(formError(e).message); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  return (
    <DataRow label={at('sshKeys', LOCALE)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-body">{error || (keys ? at('sshKeysCount', LOCALE, { n: String(keys.length) }) : '…')}</span>
        <SshKeysDialog keys={keys ?? []} reload={reload} />
      </div>
    </DataRow>
  );
}

function SshKeysDialog({ keys, reload }: { keys: Key[]; reload: () => Promise<void> }) {
  const [name, setName] = useState('');
  const [publicKey, setPublicKey] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<Key | null>(null);

  async function add(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(''); setFields({});
    try {
      await ayon('POST /v1/ssh-keys', { body: { name, publicKey } });
      setName(''); setPublicKey('');
      await reload();
    } catch (err) {
      const f = formError(err);
      // Дубликат называет уже добавленный ключ: «Этот ключ уже добавлен: «{name}»».
      const dupName = apiError(err).details?.name;
      if (f.code === 'ssh_key_duplicate' && dupName) f.fields.publicKey = authError('ssh_key_duplicate', LOCALE, { name: dupName });
      setFields(f.fields);
      if (!Object.keys(f.fields).length) setError(f.message);
    } finally { setBusy(false); }
  }

  async function remove(k: Key) {
    setBusy(true); setError('');
    try {
      await ayon('DELETE /v1/ssh-keys/:id', { params: { id: k.id } });
      setRemoving(null);
      await reload();
    } catch (err) { setError(formError(err).message); } finally { setBusy(false); }
  }

  return (
    <Dialog title={at('sshKeys', LOCALE)} description={at('sshKeysLead', LOCALE)}
      trigger={<Button variant="secondary" size="sm">{at('manage', LOCALE)}</Button>}>
      <div className="-mx-1 flex max-h-[min(60vh,560px)] flex-col gap-4 overflow-y-auto px-1">
        {error && <Callout tone="bad">{error}</Callout>}
        {keys.length === 0 ? (
          <p className="text-base text-muted">{at('sshEmpty', LOCALE)}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {keys.map((k) => (
              <li key={k.id} className="flex flex-col gap-2 rounded-lg border border-line p-3">
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0 break-words font-semibold text-ink">{k.name}</span>
                  <span className="shrink-0 text-sm text-muted">{at('keyAdded', LOCALE)} {date(k.createdAt)}</span>
                </div>
                <CodeLine code={k.fingerprint} />
                {removing?.id === k.id ? (
                  <Callout tone="warn">
                    <div className="flex flex-col items-start gap-3">
                      <p>{at('deleteKeyConfirm', LOCALE, { name: k.name })}</p>
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="danger" loading={busy} onClick={() => void remove(k)}>{at('delete', LOCALE)}</Button>
                        <Button size="sm" variant="secondary" disabled={busy} onClick={() => setRemoving(null)}>{at('cancel', LOCALE)}</Button>
                      </div>
                    </div>
                  </Callout>
                ) : (
                  <div><Button size="sm" variant="ghost" onClick={() => setRemoving(k)}>{at('delete', LOCALE)}</Button></div>
                )}
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={add} className="flex flex-col gap-4 border-t border-line pt-4" noValidate>
          <Field label={at('keyName', LOCALE)} hint={at('keyNameHint', LOCALE)} error={fields.name}>
            <Input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label={at('publicKey', LOCALE)} hint={at('publicKeyHint', LOCALE)} error={fields.publicKey}>
            <Textarea rows={4} spellCheck={false} className="font-mono text-sm" value={publicKey} onChange={(e) => setPublicKey(e.target.value)} />
          </Field>
          <Button type="submit" loading={busy && !removing} disabled={!publicKey.trim()}>{at('addKey', LOCALE)}</Button>
        </form>
      </div>
    </Dialog>
  );
}
