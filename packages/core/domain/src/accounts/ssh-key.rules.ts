/**
 * Проверка открытого SSH-ключа (change add-account-profile, spec account-profile → SSH key format).
 * Разбор и отпечаток — sshpk; база и HTTP здесь не нужны.
 */
import sshpk from 'sshpk';
import { AppError } from '@ayon/lib-errors';

export const SSH_KEY = { minRsaBits: 2048, maxLength: 16 * 1024, maxPerAccount: 50, nameMax: 100 } as const;

export type SshKeyType = 'ed25519' | 'ecdsa' | 'rsa';
export interface ParsedSshKey { type: SshKeyType; bits: number; fingerprint: string; normalized: string }

const fail = (code: 'ssh_key_private' | 'ssh_key_invalid' | 'ssh_key_weak') =>
  new AppError(code, code, 400, { fields: { publicKey: code } });

/**
 * Открытый ключ в формате OpenSSH («ssh-ed25519 AAAA… комментарий»).
 * normalized — «тип base64» без комментария: один ключ с разными комментариями даёт один отпечаток и одну строку.
 */
export function parseSshPublicKey(text: string): ParsedSshKey {
  const t = (text ?? '').trim();
  if (/PRIVATE KEY-----/.test(t)) throw fail('ssh_key_private');
  if (!t || t.length > SSH_KEY.maxLength || /[\r\n]/.test(t)) throw fail('ssh_key_invalid');
  let key: sshpk.Key;
  try {
    key = sshpk.parseKey(t, 'ssh');
  } catch {
    throw fail('ssh_key_invalid');
  }
  if (key.type !== 'ed25519' && key.type !== 'ecdsa' && key.type !== 'rsa') throw fail('ssh_key_invalid');
  if (key.type === 'rsa' && key.size < SSH_KEY.minRsaBits) throw fail('ssh_key_weak');
  const [kind, body] = key.toString('ssh').split(' ');
  return { type: key.type, bits: key.size, fingerprint: key.fingerprint('sha256').toString(), normalized: `${kind} ${body}` };
}

/** Название ключа: обрезанное, 1–100 символов. */
export function normalizeSshKeyName(name: string | undefined | null): string {
  const n = (name ?? '').trim();
  if (!n || [...n].length > SSH_KEY.nameMax) throw new AppError('field_required', 'ssh key name', 400, { fields: { name: 'field_required' } });
  return n;
}
