import { and, asc, eq } from 'drizzle-orm';
import { type Db, type Tx, users, accounts, accountMembers, auditLog } from '@ayon/db';
import type { AccountKind, AccountReviewStatus, Locale, Role } from '@ayon/types';
import type { FieldCrypto } from '@ayon/lib-field-crypto';
import { AppError, NotFoundError } from '@ayon/lib-errors';
import { MODERATOR_ROLES, afterProfileEdit, canEditProfile, companyDetailsChanged, nextReviewStatus, normalizeReviewComment } from '@ayon/domain';
import { OutboxRepository } from '../outbox/outbox.repository';
import { AccountDocumentsRepository } from '../accounts/account-documents.repository';
import type { IdentityDocument } from '../users/users.types';
import type { AccountProfileInput, ReviewSms } from './moderation.types';

const isModerator = (role: Role) => (MODERATOR_ROLES as readonly string[]).includes(role);

/**
 * Проверка данных аккаунта (spec account-moderation): очередь, решения модератора, исправление и повторная отправка клиентом.
 * Решение — UPDATE … WHERE review_status = 'pending': из двух одновременных решений проходит одно.
 */
export class ModerationRepository {
  constructor(private readonly db: Db, private readonly crypto: FieldCrypto) {}

  /** Очередь «На проверке» от самых давних. Паспорт в очередь не попадает — только в карточку. */
  async queue(limit = 100) {
    const rows = await this.db.select({
      id: accounts.id, kind: accounts.kind, name: accounts.name, taxId: accounts.taxId, submittedAt: accounts.submittedAt,
      ownerName: users.fullName, ownerEmail: users.email, ownerPhone: users.phoneEncrypted,
    }).from(accounts)
      .innerJoin(accountMembers, and(eq(accountMembers.accountId, accounts.id), eq(accountMembers.role, 'owner')))
      .innerJoin(users, eq(users.id, accountMembers.userId))
      .where(eq(accounts.reviewStatus, 'pending')).orderBy(asc(accounts.submittedAt)).limit(limit);
    return rows.map((r) => ({
      id: r.id, kind: r.kind as AccountKind, name: r.name, taxId: r.taxId, submittedAt: r.submittedAt,
      owner: { fullName: r.ownerName, email: r.ownerEmail, phone: r.ownerPhone ? this.crypto.decrypt(r.ownerPhone) : null },
    }));
  }

  /** Карточка аккаунта для модератора и администратора; показ паспорта пишется в аудит. */
  async card(accountId: string, actor: { id: string; role: Role }) {
    if (!isModerator(actor.role)) throw new NotFoundError('account');
    return this.db.transaction(async (tx) => {
      const a = await this.withOwner(tx, accountId);
      if (a.identityDocumentEncrypted) {
        await tx.insert(auditLog).values({ actorId: actor.id, action: 'account.identity.revealed', entity: 'account', entityId: accountId });
      }
      return { ...this.toProfile(a), documents: await new AccountDocumentsRepository(tx, this.crypto).list(accountId) };
    });
  }

  /** Данные своего аккаунта для формы исправления (владелец); показ паспорта — в аудит, как в readIdentityDocument. */
  async ownProfile(accountId: string, userId: string) {
    return this.db.transaction(async (tx) => {
      const a = await this.withOwner(tx, accountId);
      if (a.ownerId !== userId) throw new NotFoundError('account');
      if (a.identityDocumentEncrypted) {
        await tx.insert(auditLog).values({ actorId: userId, action: 'account.identity.revealed', entity: 'account', entityId: accountId });
      }
      return { ...this.toProfile(a), documents: await new AccountDocumentsRepository(tx, this.crypto).list(accountId) };
    });
  }

  /** Статус проверки для GET /v1/auth/me. Комментарий показывается, только пока аккаунт возвращён. */
  async reviewOf(accountIds: string[]): Promise<Map<string, { reviewStatus: AccountReviewStatus; reviewComment: string | null }>> {
    const m = new Map<string, { reviewStatus: AccountReviewStatus; reviewComment: string | null }>();
    for (const id of accountIds) {
      const [a] = await this.db.select({ s: accounts.reviewStatus, c: accounts.reviewComment }).from(accounts).where(eq(accounts.id, id)).limit(1);
      if (a) m.set(id, { reviewStatus: a.s, reviewComment: a.s === 'returned' ? a.c : null });
    }
    return m;
  }

  async reviewStatus(accountId: string): Promise<AccountReviewStatus | null> {
    const [a] = await this.db.select({ s: accounts.reviewStatus }).from(accounts).where(eq(accounts.id, accountId)).limit(1);
    return a?.s ?? null;
  }

  async kindOf(accountId: string): Promise<AccountKind | null> {
    const [a] = await this.db.select({ k: accounts.kind }).from(accounts).where(eq(accounts.id, accountId)).limit(1);
    return (a?.k as AccountKind | undefined) ?? null;
  }

  /** Одобрить. 404 — нет аккаунта; 409 review_already_decided — решение уже принято. */
  async approve(accountId: string, actorId: string, now = new Date()) {
    await this.decide(accountId, actorId, 'approve', null, now);
  }

  /** Вернуть на исправление с комментарием; SMS владельцу — событие account-review-returned в той же транзакции. */
  async returnForCorrection(accountId: string, actorId: string, comment: string, now = new Date()) {
    await this.decide(accountId, actorId, 'return', normalizeReviewComment(comment), now);
  }

  private async decide(accountId: string, actorId: string, action: 'approve' | 'return', comment: string | null, now: Date) {
    const to = nextReviewStatus('pending', action);
    await this.db.transaction(async (tx) => {
      const [row] = await tx.update(accounts)
        .set({ reviewStatus: to, reviewComment: comment, reviewedAt: now, reviewedBy: actorId, updatedAt: now })
        .where(and(eq(accounts.id, accountId), eq(accounts.reviewStatus, 'pending')))
        .returning({ id: accounts.id });
      if (!row) {
        const [a] = await tx.select({ s: accounts.reviewStatus }).from(accounts).where(eq(accounts.id, accountId)).limit(1);
        if (!a) throw new NotFoundError('account');
        nextReviewStatus(a.s, action); // бросит review_already_decided
      }
      if (action === 'approve') await AccountDocumentsRepository.assertReviewableIn(tx, accountId);
      await tx.insert(auditLog).values({
        actorId, action: action === 'approve' ? 'account.review.approved' : 'account.review.returned', entity: 'account', entityId: accountId,
        meta: comment ? { comment } : {},
      });
      if (action === 'return') {
        const owner = await this.withOwner(tx, accountId);
        // Номер уже зашифрован в users — кладём шифротекст как есть; комментарий в SMS не попадает.
        if (owner.ownerPhone) await OutboxRepository.enqueue(tx, 'account-review-returned', accountId, { phone: owner.ownerPhone, locale: owner.ownerLocale });
      }
    });
  }

  /**
   * Изменение данных регистрации владельцем: в returned и approved, в pending — 409 profile_locked.
   * Вид аккаунта, телефон и email здесь не меняются (email — только через подтверждение, spec account-profile).
   * Проверенный аккаунт с изменениями сразу уходит на проверку (spec account-moderation → Approved account data change).
   */
  async updateProfile(accountId: string, userId: string, v: AccountProfileInput, now = new Date()): Promise<AccountReviewStatus> {
    return this.db.transaction(async (tx) => {
      const a = await this.lockOwned(tx, accountId, userId);
      if (!canEditProfile(a.reviewStatus)) throw new AppError('profile_locked', 'profile locked', 409);
      const cur = await this.withOwner(tx, accountId);
      const fullName = v.fullName.trim();
      const next = a.kind === 'company'
        ? { name: v.company!.name.trim(), taxId: v.company!.taxId.trim(), legalAddress: v.company!.legalAddress.trim() }
        : { name: fullName, identityDocumentEncrypted: this.crypto.encrypt(JSON.stringify(v.person)) };
      const newDocuments = !!v.documents && await AccountDocumentsRepository.bindIn(tx, { accountId, kind: a.kind, owner: { userId }, documents: v.documents });
      const changed = newDocuments || fullName !== cur.ownerName || (a.kind === 'company'
        ? companyDetailsChanged({ name: cur.name, taxId: cur.taxId ?? '', legalAddress: cur.legalAddress ?? '' }, next)
        : !cur.identityDocumentEncrypted || !samePassport(v.person!, JSON.parse(this.crypto.decrypt(cur.identityDocumentEncrypted)) as IdentityDocument));
      const status = afterProfileEdit(a.reviewStatus, changed);
      if (!changed) return status;
      await AccountDocumentsRepository.assertCompleteIn(tx, accountId, a.kind);
      await tx.update(users).set({ fullName, updatedAt: now }).where(eq(users.id, userId));
      await tx.update(accounts).set({
        ...next, updatedAt: now,
        ...(status !== a.reviewStatus ? { reviewStatus: status, reviewComment: null, submittedAt: now } : {}),
      }).where(eq(accounts.id, accountId));
      await tx.insert(auditLog).values({ actorId: userId, action: 'account.profile.updated', entity: 'account', entityId: accountId, meta: { status } });
      return status;
    });
  }

  /** Повторная отправка на проверку: returned → pending, аккаунт снова в очереди (по новому времени). */
  async resubmit(accountId: string, userId: string, now = new Date()) {
    await this.db.transaction(async (tx) => {
      const a = await this.lockOwned(tx, accountId, userId);
      const to = nextReviewStatus(a.reviewStatus, 'resubmit');
      await AccountDocumentsRepository.assertCompleteIn(tx, accountId, a.kind);
      await tx.update(accounts).set({ reviewStatus: to, reviewComment: null, submittedAt: now, updatedAt: now }).where(eq(accounts.id, accountId));
      await tx.insert(auditLog).values({ actorId: userId, action: 'account.review.resubmitted', entity: 'account', entityId: accountId });
    });
  }

  /** Расшифровка события account-review-returned для диспетчера уведомлений. */
  readSmsEvent(payload: unknown): ReviewSms | null {
    const p = payload as { phone?: string; locale?: Locale };
    if (!p?.phone) return null;
    return { phone: this.crypto.decrypt(p.phone), locale: p.locale ?? 'ru' };
  }

  // ---- внутреннее

  private async lockOwned(tx: Tx, accountId: string, userId: string) {
    const [a] = await tx.select({ kind: accounts.kind, reviewStatus: accounts.reviewStatus }).from(accounts)
      .innerJoin(accountMembers, and(eq(accountMembers.accountId, accounts.id), eq(accountMembers.userId, userId), eq(accountMembers.role, 'owner')))
      .where(eq(accounts.id, accountId)).for('update', { of: accounts }).limit(1);
    if (!a) throw new NotFoundError('account');
    return a;
  }

  private async withOwner(tx: Tx, accountId: string) {
    const [a] = await tx.select({
      id: accounts.id, kind: accounts.kind, name: accounts.name, taxId: accounts.taxId, legalAddress: accounts.legalAddress,
      identityDocumentEncrypted: accounts.identityDocumentEncrypted, reviewStatus: accounts.reviewStatus, reviewComment: accounts.reviewComment,
      submittedAt: accounts.submittedAt, reviewedAt: accounts.reviewedAt,
      ownerId: users.id, ownerName: users.fullName, ownerEmail: users.email, ownerPhone: users.phoneEncrypted, ownerLocale: users.locale,
    }).from(accounts)
      .innerJoin(accountMembers, and(eq(accountMembers.accountId, accounts.id), eq(accountMembers.role, 'owner')))
      .innerJoin(users, eq(users.id, accountMembers.userId))
      .where(eq(accounts.id, accountId)).limit(1);
    if (!a) throw new NotFoundError('account');
    return { ...a, ownerLocale: a.ownerLocale as Locale };
  }

  private toProfile(a: Awaited<ReturnType<ModerationRepository['withOwner']>>) {
    return {
      id: a.id, kind: a.kind as AccountKind, reviewStatus: a.reviewStatus, reviewComment: a.reviewComment,
      submittedAt: a.submittedAt, reviewedAt: a.reviewedAt,
      fullName: a.ownerName, email: a.ownerEmail, phone: a.ownerPhone ? this.crypto.decrypt(a.ownerPhone) : null,
      company: a.kind === 'company' ? { name: a.name, taxId: a.taxId ?? '', legalAddress: a.legalAddress ?? '' } : null,
      person: a.identityDocumentEncrypted ? JSON.parse(this.crypto.decrypt(a.identityDocumentEncrypted)) as IdentityDocument : null,
    };
  }
}


/** «Кем выдан» прежних аккаунтов не сравнивается: в форме его больше нет, и это не изменение данных. */
function samePassport(a: IdentityDocument, b: IdentityDocument): boolean {
  return a.passportNumber === b.passportNumber && a.issuedAt === b.issuedAt && a.birthDate === b.birthDate;
}
