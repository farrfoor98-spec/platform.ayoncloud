/**
 * Шифрование отдельных полей (только сервер).
 * - encrypt/decrypt: AES-256-GCM, формат "v1.<iv>.<tag>.<data>" — версия позволяет сменить ключ.
 * - blindIndex: HMAC-SHA256 для точного поиска по зашифрованному полю (колонки *Hash).
 * По зашифрованным полям нельзя сортировать, фильтровать диапазоном и искать по подстроке.
 */
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

export interface FieldCryptoKeys { encryptionKey: Buffer; indexKey: Buffer }

export function keysFromEnv(env: NodeJS.ProcessEnv = process.env): FieldCryptoKeys {
  const encryptionKey = Buffer.from(env.FIELD_ENCRYPTION_KEY ?? '', 'base64');
  const indexKey = Buffer.from(env.FIELD_INDEX_KEY ?? '', 'base64');
  if (encryptionKey.length !== 32 || indexKey.length !== 32) {
    throw new Error('FIELD_ENCRYPTION_KEY and FIELD_INDEX_KEY must be 32 bytes in base64');
  }
  return { encryptionKey, indexKey };
}

export class FieldCrypto {
  constructor(private readonly keys: FieldCryptoKeys) {}

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.keys.encryptionKey, iv);
    const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
    return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), data.toString('base64')].join('.');
  }

  decrypt(token: string): string {
    const [v, iv, tag, data] = token.split('.');
    if (v !== 'v1' || !iv || !tag || !data) throw new Error('Unknown encrypted field format');
    const d = createDecipheriv('aes-256-gcm', this.keys.encryptionKey, Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
  }

  /** Файл целиком: байт версии (1) + iv (12) + tag (16) + данные. */
  encryptBytes(plain: Buffer): Buffer {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.keys.encryptionKey, iv);
    const data = Buffer.concat([c.update(plain), c.final()]);
    return Buffer.concat([Buffer.from([1]), iv, c.getAuthTag(), data]);
  }

  decryptBytes(sealed: Buffer): Buffer {
    if (sealed.length < 29 || sealed[0] !== 1) throw new Error('Unknown encrypted file format');
    const d = createDecipheriv('aes-256-gcm', this.keys.encryptionKey, sealed.subarray(1, 13));
    d.setAuthTag(sealed.subarray(13, 29));
    return Buffer.concat([d.update(sealed.subarray(29)), d.final()]);
  }

  /** Нормализуйте значение (trim, lower-case, формат телефона) до вызова. */
  blindIndex(normalized: string): string {
    return createHmac('sha256', this.keys.indexKey).update(normalized, 'utf8').digest('base64url');
  }
}
