import { and, asc, eq } from 'drizzle-orm';
import { type Db, type Tx, users, accounts, accountMembers, auditLog } from '@ayon/db';
import type { AccountKind, AccountReviewStatus } from '@ayon/types';
import type { FieldCrypto } from '@ayon/lib-field-crypto';
import { NotFoundError } from '@ayon/lib-errors';
import { type BankDetails, afterProfileEdit, companyDetailsChanged, normalizeBankDetails } from '@ayon/domain';
import type { AccountDetails, AccountListItem, AccountUpdateInput, PersonalInput } from './accounts.types';

/**
 * Аккаунты пользователя, реквизиты и личные данные (change add-account-profile).
 * Банковские реквизиты — JSON в bank_details_encrypted, шифруются здесь. Чужой аккаунт — 404 (spec auth-sessions → Account membership).
 */
export class AccountsRepository {
  constructor(private readonly db: Db, private readonly crypto: FieldCrypto) {}

  /** Аккаунты пользователя для переключателя: от старых к новым. */
  async listForUser(userId: string): Promise<AccountListItem[]> {
    const rows = await this.db.select({ id: accounts.id, kind: accounts.kind, name: accounts.name, memberRole: accountMembers.role, reviewStatus: accounts.reviewStatus })
      .from(accountMembers).innerJoin(accounts, eq(accounts.id, accountMembers.accountId))
      .where(eq(accountMembers.userId, userId)).orderBy(asc(accounts.createdAt));
    return rows.map((r) => ({ ...r, kind: r.kind as AccountKind }));
  }

  /** Новая компания: на проверке, пользователь — владелец (spec account-profile → Additional company). Поля проверены вызывающим. */
  async createCompany(userId: string, c: { name: string; taxId: string; legalAddress: string }, now = new Date()): Promise<string> {
    return this.db.transaction(async (tx) => {
      const [a] = await tx.insert(accounts).values({
        kind: 'company', name: c.name.trim(), taxId: c.taxId.trim(), legalAddress: c.legalAddress.trim(),
        reviewStatus: 'pending', submittedAt: now, createdAt: now, updatedAt: now,
      }).returning({ id: accounts.id });
      await tx.insert(accountMembers).values({ accountId: a.id, userId, role: 'owner' });
      await tx.insert(auditLog).values({ actorId: userId, action: 'account.created', entity: 'account', entityId: a.id });
      return a.id;
    });
  }

  /** Данные аккаунта участнику; банковские реквизиты расшифрованы. */
  async details(accountId: string, userId: string): Promise<AccountDetails> {
    const [a] = await this.db.select({
      id: accounts.id, kind: accounts.kind, name: accounts.name, taxId: accounts.taxId, legalAddress: accounts.legalAddress,
      bank: accounts.bankDetailsEncrypted, reviewStatus: accounts.reviewStatus,
    }).from(accounts)
      .innerJoin(accountMembers, and(eq(accountMembers.accountId, accounts.id), eq(accountMembers.userId, userId)))
      .where(eq(accounts.id, accountId)).limit(1);
    if (!a) throw new NotFoundError('account');
    return {
      id: a.id, kind: a.kind as AccountKind, name: a.name, reviewStatus: a.reviewStatus,
      company: a.kind === 'company' ? { name: a.name, taxId: a.taxId ?? '', legalAddress: a.legalAddress ?? '' } : null,
      bank: a.bank ? JSON.parse(this.crypto.decrypt(a.bank)) as BankDetails : null,
    };
  }

  /**
   * Реквизиты компании. Название, ИНН и адрес — данные модерации: в pending — 409 profile_locked,
   * в approved изменения сразу отправляют аккаунт на проверку. Банк меняется в любом статусе. Поля проверены вызывающим.
   */
  async update(accountId: string, userId: string, v: AccountUpdateInput, now = new Date()): Promise<AccountReviewStatus> {
    return this.db.transaction(async (tx) => {
      const a = await this.lockMember(tx, accountId, userId);
      const set: Partial<typeof accounts.$inferInsert> = { updatedAt: now };
      let status = a.reviewStatus;
      if (v.company && a.kind === 'company' && companyDetailsChanged(a, v.company)) {
        status = afterProfileEdit(a.reviewStatus, true);
        if (v.company.name !== undefined) set.name = v.company.name.trim();
        if (v.company.taxId !== undefined) set.taxId = v.company.taxId.trim();
        if (v.company.legalAddress !== undefined) set.legalAddress = v.company.legalAddress.trim();
        if (status !== a.reviewStatus) Object.assign(set, { reviewStatus: status, reviewComment: null, submittedAt: now });
      }
      if (v.bank !== undefined) set.bankDetailsEncrypted = v.bank ? this.crypto.encrypt(JSON.stringify(normalizeBankDetails(v.bank))) : null;
      await tx.update(accounts).set(set).where(eq(accounts.id, accountId));
      await tx.insert(auditLog).values({
        actorId: userId, action: 'account.details.updated', entity: 'account', entityId: accountId,
        meta: { fields: Object.keys(set).filter((k) => k !== 'updatedAt' && k !== 'bankDetailsEncrypted').concat(v.bank !== undefined ? ['bank'] : []), status },
      });
      return status;
    });
  }

  /**
   * ФИО и язык писем. ФИО владельца аккаунта частного лица — данные паспорта: такой аккаунт получает то же имя
   * и в статусе approved уходит на проверку; в pending — 409 profile_locked (spec account-profile → Personal details).
   */
  async updatePersonal(userId: string, v: PersonalInput, now = new Date()) {
    await this.db.transaction(async (tx) => {
      const [u] = await tx.select({ fullName: users.fullName }).from(users).where(eq(users.id, userId)).for('update').limit(1);
      if (!u) throw new NotFoundError('user');
      const fullName = v.fullName?.trim();
      if (fullName !== undefined && fullName !== u.fullName) {
        const persons = await tx.select({ id: accounts.id, reviewStatus: accounts.reviewStatus }).from(accounts)
          .innerJoin(accountMembers, and(eq(accountMembers.accountId, accounts.id), eq(accountMembers.userId, userId), eq(accountMembers.role, 'owner')))
          .where(eq(accounts.kind, 'person')).for('update', { of: accounts });
        for (const p of persons) {
          const status = afterProfileEdit(p.reviewStatus, true);
          await tx.update(accounts).set(status !== p.reviewStatus
            ? { name: fullName, reviewStatus: status, reviewComment: null, submittedAt: now, updatedAt: now }
            : { name: fullName, updatedAt: now }).where(eq(accounts.id, p.id));
        }
      }
      await tx.update(users).set({ ...(fullName !== undefined ? { fullName } : {}), ...(v.locale ? { locale: v.locale } : {}), updatedAt: now }).where(eq(users.id, userId));
      await tx.insert(auditLog).values({ actorId: userId, action: 'user.profile.updated', entity: 'user', entityId: userId, meta: { fields: Object.keys(v) } });
    });
  }

  private async lockMember(tx: Tx, accountId: string, userId: string) {
    const [a] = await tx.select({ kind: accounts.kind, reviewStatus: accounts.reviewStatus, name: accounts.name, taxId: accounts.taxId, legalAddress: accounts.legalAddress })
      .from(accounts)
      .innerJoin(accountMembers, and(eq(accountMembers.accountId, accounts.id), eq(accountMembers.userId, userId)))
      .where(eq(accounts.id, accountId)).for('update', { of: accounts }).limit(1);
    if (!a) throw new NotFoundError('account');
    return { ...a, name: a.name, taxId: a.taxId ?? '', legalAddress: a.legalAddress ?? '' };
  }
}
