import { and, asc, count, eq } from 'drizzle-orm';
import { type Db, accounts, auditLog, sshKeys } from '@ayon/db';
import { AppError, NotFoundError } from '@ayon/lib-errors';
import { type ParsedSshKey, SSH_KEY } from '@ayon/domain';
import { isUniqueViolation as isUnique } from '../shared/pg-errors';
import type { SshKeyItem } from './accounts.types';

/**
 * SSH-ключи аккаунта (spec account-profile → SSH key list). Ключ разобран и проверен вызывающим (parseSshPublicKey).
 * Членство в аккаунте проверяет AuthGuard (X-Account-Id); здесь всё фильтруется по accountId.
 */
export class SshKeysRepository {
  constructor(private readonly db: Db) {}

  async list(accountId: string): Promise<SshKeyItem[]> {
    const rows = await this.db.select({ id: sshKeys.id, name: sshKeys.name, fingerprint: sshKeys.fingerprint, createdAt: sshKeys.createdAt })
      .from(sshKeys).where(eq(sshKeys.accountId, accountId)).orderBy(asc(sshKeys.createdAt));
    return rows.map((r) => ({ ...r, fingerprint: r.fingerprint ?? '' }));
  }

  /** Добавить. 409 ssh_key_duplicate (details.name — название существующего), 409 ssh_key_limit — уже 50 ключей. */
  async add(accountId: string, actorId: string, name: string, key: ParsedSshKey, now = new Date()): Promise<SshKeyItem> {
    try {
      return await this.db.transaction(async (tx) => {
        // Блокировка строки аккаунта: два одновременных добавления не обойдут лимит.
        await tx.select({ id: accounts.id }).from(accounts).where(eq(accounts.id, accountId)).for('update');
        const [dup] = await tx.select({ name: sshKeys.name }).from(sshKeys)
          .where(and(eq(sshKeys.accountId, accountId), eq(sshKeys.fingerprint, key.fingerprint))).limit(1);
        if (dup) throw duplicate(dup.name);
        const [{ n }] = await tx.select({ n: count() }).from(sshKeys).where(eq(sshKeys.accountId, accountId));
        if (n >= SSH_KEY.maxPerAccount) throw new AppError('ssh_key_limit', 'ssh key limit', 409);
        const [row] = await tx.insert(sshKeys).values({ accountId, name, publicKey: key.normalized, fingerprint: key.fingerprint, createdAt: now, updatedAt: now })
          .returning({ id: sshKeys.id, name: sshKeys.name, fingerprint: sshKeys.fingerprint, createdAt: sshKeys.createdAt });
        await tx.insert(auditLog).values({ actorId, action: 'ssh_key.added', entity: 'account', entityId: accountId, meta: { fingerprint: key.fingerprint } });
        return { ...row, fingerprint: row.fingerprint ?? key.fingerprint };
      });
    } catch (e) {
      if (isUnique(e, 'ssh_keys_account_fingerprint_uq')) throw duplicate(name);
      throw e;
    }
  }

  /** Удалить ключ аккаунта; с уже созданных серверов он не удаляется. Чужой — 404. */
  async remove(accountId: string, actorId: string, id: string) {
    await this.db.transaction(async (tx) => {
      const [row] = await tx.delete(sshKeys).where(and(eq(sshKeys.id, id), eq(sshKeys.accountId, accountId))).returning({ fingerprint: sshKeys.fingerprint });
      if (!row) throw new NotFoundError('ssh_key');
      await tx.insert(auditLog).values({ actorId, action: 'ssh_key.removed', entity: 'account', entityId: accountId, meta: { fingerprint: row.fingerprint } });
    });
  }
}

const duplicate = (name: string) => new AppError('ssh_key_duplicate', 'ssh key duplicate', 409, { fields: { publicKey: 'ssh_key_duplicate' }, name });
