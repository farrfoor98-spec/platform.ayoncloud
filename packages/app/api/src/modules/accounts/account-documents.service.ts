/**
 * Документы аккаунта (change add-identity-documents, spec identity-documents): загрузка до отправки формы и выдача сотруднику.
 * В хранилище уходит только зашифрованное содержимое.
 */
import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { AccountDocumentSlot, Role } from '@ayon/types';
import { AccountDocumentsRepository, OtpRepository, type AccountDocumentFile, type AccountDocumentItem, type DocumentOwner } from '@ayon/repository';
import { assertDocument, documentMime, normalizePhone, safeFileName } from '@ayon/domain';
import { AppError } from '@ayon/lib-errors';
import { PROVIDERS } from '../../composition/tokens';
import type { Providers } from '../../composition/providers';
import { uploadedName, type UploadedFile } from '../support/support.service';

@Injectable()
export class AccountDocumentsService {
  constructor(
    private readonly documents: AccountDocumentsRepository,
    private readonly otp: OtpRepository,
    @Inject(PROVIDERS) private readonly providers: Providers,
  ) {}

  /** До регистрации: доступ — действующее подтверждение номера; файл связан с номером, а не с токеном. */
  async uploadForRegistration(v: { phone: string; registrationToken: string; slot: AccountDocumentSlot }, file: UploadedFile | undefined) {
    const phone = normalizePhone(v.phone);
    if (!phone) throw new AppError('phone_invalid', 'phone invalid', 400, { fields: { phone: 'phone_invalid' } });
    await this.otp.checkRegistrationToken({ token: v.registrationToken, phone });
    return this.upload({ phoneHash: this.otp.phoneHash(phone) }, v.slot, file);
  }

  async upload(owner: DocumentOwner, slot: AccountDocumentSlot, file: UploadedFile | undefined): Promise<AccountDocumentItem> {
    if (!file) throw new AppError('validation_failed', 'file is required', 400, { fields: { file: 'document_required' } });
    const kind = assertDocument(file.buffer.subarray(0, 8192), file.size, slot);
    const storageKey = `identity/${randomUUID()}`;
    // Сначала строка (лимит загрузок), потом файл: сбой между ними уберёт очистка.
    const row = await this.documents.create({ owner, slot, storageKey, fileName: safeFileName(uploadedName(file.originalname)), kind, sizeBytes: file.size });
    try {
      await this.providers.storage.put(storageKey, this.documents.seal(file.buffer), 'application/octet-stream');
    } catch (e) {
      await this.documents.remove(row.id).catch(() => undefined);
      throw e;
    }
    return row;
  }

  list(accountId: string) { return this.documents.list(accountId); }

  async file(accountId: string, documentId: string, actor: { id: string; role: Role }): Promise<{ file: AccountDocumentFile; body: Buffer; mime: string }> {
    const file = await this.documents.reveal(accountId, documentId, actor);
    return { file, body: this.documents.open(await this.providers.storage.get(file.storageKey)), mime: documentMime[file.kind] };
  }
}
