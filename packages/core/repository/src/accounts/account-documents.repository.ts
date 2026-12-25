import { and, asc, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import { type Db, type Tx, accountDocuments, accountMembers, accounts, auditLog } from '@ayon/db';
import { DOCUMENT_UPLOADS_PER_HOUR, documentField, requiredDocuments, type AccountDocumentSlot, type AccountKind, type Role } from '@ayon/types';
import type { FieldCrypto } from '@ayon/lib-field-crypto';
import { AppError } from '@ayon/lib-errors';
import { MODERATOR_ROLES, missingDocumentFields } from '@ayon/domain';
import type { AccountDocumentFile, AccountDocumentIds, AccountDocumentItem, DocumentOwner, NewAccountDocument } from './account-documents.types';

const HOUR_MS = 3_600_000;
const ORPHAN_TTL_MS = 24 * HOUR_MS;
const notFound = () => new AppError('document_not_found', 'document_not_found', 404);

/**
 * Документы аккаунта (change add-identity-documents, spec identity-documents).
 * Файл загружается до отправки формы (account_id = NULL) и привязывается в транзакции формы; прежний документ того же вида отвязывается.
 * Содержимое шифруется здесь (seal/open), в хранилище открытым не попадает.
 */
export class AccountDocumentsRepository {
  constructor(private readonly db: Db | Tx, private readonly crypto: FieldCrypto) {}

  seal(body: Buffer): Buffer { return this.crypto.encryptBytes(body); }
  open(sealed: Buffer): Buffer { return this.crypto.decryptBytes(sealed); }

  /** Строка загрузки. До регистрации — не больше 20 в час на номер (429 document_rate_limited). */
  async create(d: NewAccountDocument): Promise<AccountDocumentItem> {
    const now = d.now ?? new Date();
    return this.db.transaction(async (tx) => {
      if ('phoneHash' in d.owner) {
        const hash = d.owner.phoneHash;
        // Сериализуем загрузки одного номера, чтобы лимит нельзя было обойти параллельными запросами.
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${'doc:' + hash}))`);
        const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(accountDocuments)
          .where(and(eq(accountDocuments.uploadedPhoneHash, hash), gt(accountDocuments.createdAt, new Date(now.getTime() - HOUR_MS))));
        if (n >= DOCUMENT_UPLOADS_PER_HOUR) throw new AppError('document_rate_limited', 'document_rate_limited', 429);
      }
      const [row] = await tx.insert(accountDocuments).values({
        slot: d.slot, storageKey: d.storageKey, fileNameEncrypted: this.crypto.encrypt(d.fileName), kind: d.kind, sizeBytes: d.sizeBytes, createdAt: now,
        ...('phoneHash' in d.owner ? { uploadedPhoneHash: d.owner.phoneHash } : { uploadedBy: d.owner.userId }),
      }).returning();
      return this.toItem(row!);
    });
  }

  /** Удалить строку, если файл не удалось сохранить в хранилище. */
  async remove(id: string): Promise<void> {
    await this.db.delete(accountDocuments).where(and(eq(accountDocuments.id, id), isNull(accountDocuments.accountId)));
  }

  async list(accountId: string): Promise<AccountDocumentItem[]> {
    const rows = await this.db.select().from(accountDocuments).where(eq(accountDocuments.accountId, accountId)).orderBy(asc(accountDocuments.slot));
    const order = [...requiredDocuments.person, ...requiredDocuments.company] as AccountDocumentSlot[];
    return rows.map((r) => this.toItem(r)).sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot));
  }

  /** Файл для владельца аккаунта, модератора и администратора (как readIdentityDocument), остальным — 404; показ пишется в аудит до выдачи содержимого. */
  async reveal(accountId: string, documentId: string, actor: { id: string; role: Role }): Promise<AccountDocumentFile> {
    return this.db.transaction(async (tx) => {
      if (!(MODERATOR_ROLES as readonly string[]).includes(actor.role)) {
        const [owner] = await tx.select({ id: accountMembers.accountId }).from(accountMembers)
          .where(and(eq(accountMembers.accountId, accountId), eq(accountMembers.userId, actor.id), eq(accountMembers.role, 'owner'))).limit(1);
        if (!owner) throw notFound();
      }
      const [d] = await tx.select().from(accountDocuments).where(and(eq(accountDocuments.id, documentId), eq(accountDocuments.accountId, accountId))).limit(1);
      if (!d) throw notFound();
      await tx.insert(auditLog).values({ actorId: actor.id, action: 'account.document.revealed', entity: 'account', entityId: accountId, meta: { slot: d.slot } });
      return { ...this.toItem(d), storageKey: d.storageKey };
    });
  }

  /** Не отправленные и заменённые документы старше 24 часов: строки удаляются, ключи возвращаются, чтобы удалить файлы. */
  async purgeOrphans(now = new Date()): Promise<string[]> {
    const rows = await this.db.delete(accountDocuments)
      .where(and(isNull(accountDocuments.accountId), lt(accountDocuments.createdAt, new Date(now.getTime() - ORPHAN_TTL_MS))))
      .returning({ storageKey: accountDocuments.storageKey });
    return rows.map((r) => r.storageKey);
  }

  /**
   * Привязать документы формы к аккаунту вместо прежних; лишние для вида аккаунта игнорируются. true — что-то заменено.
   * Чужой, уже использованный, неизвестный или загруженный для другого поля → document_invalid у этого поля.
   */
  static async bindIn(tx: Tx, v: { accountId: string; kind: AccountKind; owner: DocumentOwner; documents: AccountDocumentIds }): Promise<boolean> {
    let changed = false;
    const fields: Record<string, 'document_invalid'> = {};
    for (const slot of requiredDocuments[v.kind] as readonly AccountDocumentSlot[]) {
      const id = v.documents[documentField[slot]];
      if (!id) continue;
      const [d] = await tx.select().from(accountDocuments).where(eq(accountDocuments.id, id)).limit(1).for('update');
      if (d && d.accountId === v.accountId && d.slot === slot) continue; // уже привязан: повторное сохранение формы
      const own = !!d && d.accountId === null && ('phoneHash' in v.owner ? d.uploadedPhoneHash === v.owner.phoneHash : d.uploadedBy === v.owner.userId);
      if (!own || d.slot !== slot) { fields[`documents.${documentField[slot]}`] = 'document_invalid'; continue; }
      await tx.update(accountDocuments).set({ accountId: null, uploadedBy: null, uploadedPhoneHash: null })
        .where(and(eq(accountDocuments.accountId, v.accountId), eq(accountDocuments.slot, slot)));
      await tx.update(accountDocuments).set({ accountId: v.accountId, uploadedPhoneHash: null }).where(eq(accountDocuments.id, id));
      changed = true;
    }
    if (Object.keys(fields).length) throw new AppError('validation_failed', 'invalid documents', 400, { fields });
    return changed;
  }

  /** Все обязательные документы на месте, иначе document_required у полей. */
  static async assertCompleteIn(tx: Tx, accountId: string, kind: AccountKind): Promise<void> {
    const fields = missingDocumentFields(kind, await slotsIn(tx, accountId));
    if (Object.keys(fields).length) throw new AppError('validation_failed', 'documents missing', 400, { fields });
  }

  /** Одобрить можно только аккаунт с документами (spec account-moderation → Moderator approves account). */
  static async assertReviewableIn(tx: Tx, accountId: string): Promise<void> {
    const [a] = await tx.select({ kind: accounts.kind }).from(accounts).where(eq(accounts.id, accountId)).limit(1);
    if (a && Object.keys(missingDocumentFields(a.kind, await slotsIn(tx, accountId))).length) {
      throw new AppError('review_documents_missing', 'review_documents_missing', 409);
    }
  }

  private toItem(d: typeof accountDocuments.$inferSelect): AccountDocumentItem {
    return { id: d.id, slot: d.slot, kind: d.kind, fileName: this.crypto.decrypt(d.fileNameEncrypted), sizeBytes: d.sizeBytes };
  }
}

async function slotsIn(tx: Tx, accountId: string): Promise<AccountDocumentSlot[]> {
  return (await tx.select({ slot: accountDocuments.slot }).from(accountDocuments).where(eq(accountDocuments.accountId, accountId))).map((r) => r.slot);
}
