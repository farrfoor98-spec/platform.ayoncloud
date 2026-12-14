import { randomUUID, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { Db } from '@ayon/db';
import type { ClientTicketDto, ClientTicketListItemDto, StaffQueueItemDto, StaffTicketDto, TicketAttachmentDto } from '@ayon/schema';
import { AttachmentsRepository, TicketsRepository, type AttachmentFile, type QueueFilter, type StaffUpdateInput } from '@ayon/repository';
import { assertAttachment, attachmentMime, safeFileName } from '@ayon/domain';
import { AppError } from '@ayon/lib-errors';
import { createLogger } from '@ayon/lib-logger';
import { S3Storage } from '@ayon/lib-storage';
import { DB, PROVIDERS } from '../../composition/tokens';
import type { Providers } from '../../composition/providers';

/** Ссылка на скачивание живёт 10 минут (design, решение 9). */
export const ATTACHMENT_URL_TTL_MS = 10 * 60_000;
const log = createLogger('support');
const notFound = () => new AppError('ticket_not_found', 'ticket_not_found', 404);
const iso = (d: Date | null) => d?.toISOString() ?? null;

/** Загруженный файл от multer (memoryStorage). */
export interface UploadedFile { buffer: Buffer; size: number; originalname: string }

/** multer отдаёт имя файла из заголовка как latin1: «скрин.png» приходит байтами UTF-8 — собираем обратно. */
export function uploadedName(raw: string): string {
  if (!/[\u0080-\u00ff]/.test(raw) || /[^\u0000-\u00ff]/.test(raw)) return raw;
  const utf8 = Buffer.from(raw, 'latin1').toString('utf8');
  return utf8.includes('\uFFFD') ? raw : utf8;
}

/**
 * Обращения и вложения (change add-support-tickets, spec support). Доступ к обращению — в запросах репозитория
 * (свой аккаунт, без заметок для клиента); здесь — файлы, подпись ссылок и сборка DTO.
 */
@Injectable()
export class SupportService implements OnModuleInit {
  readonly tickets: TicketsRepository;
  private readonly files: AttachmentsRepository;
  private readonly urlKey: Buffer;

  constructor(@Inject(DB) db: Db, @Inject(PROVIDERS) private readonly providers: Providers) {
    this.tickets = new TicketsRepository(db);
    this.files = new AttachmentsRepository(db);
    // Ключ подписи ссылок выводится из SESSION_SECRET с отдельной меткой; без секрета (разработка) — случайный на процесс.
    const secret = process.env.SESSION_SECRET;
    if (!secret && process.env.NODE_ENV === 'production') throw new Error('SESSION_SECRET is required');
    this.urlKey = createHmac('sha256', secret || randomBytes(32)).update('attachment-url').digest();
  }

  /** Бакет S3 создаётся при старте, если его нет; ошибка не роняет API — повторится при первой записи. */
  async onModuleInit() {
    const s = this.providers.storage;
    if (s instanceof S3Storage) await s.ensureBucket().catch((e: Error) => log.error('storage bucket', { error: e.message }));
  }

  // ---------------------------------------------------------------- клиент

  async listForClient(accountId: string | null): Promise<ClientTicketListItemDto[]> {
    return accountId ? (await this.tickets.listForClient(accountId)).map(clientListDto) : [];
  }

  async getForClient(accountId: string | null, number: number): Promise<ClientTicketDto> {
    if (!accountId) throw notFound();
    const t = await this.tickets.getForClient(accountId, number);
    return {
      ...clientListDto(t), resolvedAt: iso(t.resolvedAt), canReply: t.canReply,
      messages: t.messages.map((m) => ({ id: m.id, body: m.body, createdAt: m.createdAt.toISOString(), author: m.author, attachments: m.attachments })),
    };
  }

  async create(accountId: string | null, userId: string, b: { subject: string; text: string; serviceId?: string | null; attachmentIds: string[] }) {
    if (!accountId) throw new AppError('account_not_approved', 'account_not_approved', 403);
    const t = await this.tickets.create({ accountId, userId, subject: b.subject, text: b.text, serviceId: b.serviceId ?? null, attachmentIds: b.attachmentIds });
    return { number: t.number };
  }

  async clientReply(accountId: string | null, userId: string, number: number, text: string, attachmentIds: string[]) {
    if (!accountId) throw notFound();
    await this.tickets.clientReply(accountId, userId, number, text, attachmentIds);
  }

  // ---------------------------------------------------------------- сотрудник

  async queue(filter: QueueFilter): Promise<StaffQueueItemDto[]> {
    return (await this.tickets.queue(filter)).map(staffQueueDto);
  }

  async getForStaff(number: number): Promise<StaffTicketDto> {
    const t = await this.tickets.getForStaff(number);
    return {
      ...staffQueueDto(t), service: t.service, resolvedAt: iso(t.resolvedAt),
      messages: t.messages.map((m) => ({ id: m.id, body: m.body, createdAt: m.createdAt.toISOString(), author: m.author, attachments: m.attachments, internal: m.internal })),
    };
  }

  staffMessage(number: number, userId: string, text: string, internal: boolean, attachmentIds: string[]) {
    return this.tickets.staffMessage(number, userId, text, internal, attachmentIds);
  }

  staffUpdate(number: number, input: StaffUpdateInput) { return this.tickets.staffUpdate(number, input); }
  assignees() { return this.tickets.assignees(); }

  // ---------------------------------------------------------------- вложения

  /** Проверка размера и формата по содержимому, запись в хранилище, строка без сообщения (привяжется при отправке). */
  async upload(userId: string, file: UploadedFile | undefined): Promise<TicketAttachmentDto> {
    if (!file) throw new AppError('validation_failed', 'file is required', 400, { fields: { file: 'field_required' } });
    const name = uploadedName(file.originalname);
    const kind = assertAttachment(file.buffer.subarray(0, 8192), file.size, name);
    const storageKey = `tickets/${randomUUID()}`;
    await this.providers.storage.put(storageKey, file.buffer, attachmentMime[kind]);
    try {
      return await this.files.create({ userId, storageKey, fileName: safeFileName(name), kind, sizeBytes: file.size });
    } catch (e) {
      await this.providers.storage.delete(storageKey).catch(() => undefined);
      throw e;
    }
  }

  /** Ссылка после проверки доступа: клиент — файл своего аккаунта не из заметки, сотрудник (engineer, admin) — любой. */
  async url(a: { kind: string; role: string; userId: string; accountId: string | null }, id: string, now = Date.now()) {
    if (a.kind === 'client') {
      if (!a.accountId) throw new AppError('attachment_not_found', 'attachment_not_found', 404);
      await this.files.forClient(a.accountId, a.userId, id);
    } else {
      if (a.role !== 'engineer' && a.role !== 'admin') throw new AppError('forbidden', 'forbidden', 403);
      await this.files.forStaff(a.userId, id);
    }
    const exp = now + ATTACHMENT_URL_TTL_MS;
    return { url: `/v1/attachments/${id}/download?exp=${exp}&sig=${this.sign(id, exp)}`, expiresAt: new Date(exp).toISOString() };
  }

  /** Файл по подписанной ссылке: подпись неверна или срок вышел — 410 attachment_link_expired. */
  async download(id: string, exp: string | undefined, sig: string | undefined, now = Date.now()): Promise<{ file: AttachmentFile; body: Buffer; mime: string }> {
    const e = Number(exp);
    if (!sig || !Number.isFinite(e) || e < now || !this.verify(id, e, sig)) throw new AppError('attachment_link_expired', 'attachment_link_expired', 410);
    const file = await this.files.byId(id);
    return { file, body: await this.providers.storage.get(file.storageKey), mime: attachmentMime[file.kind] };
  }

  /** Не приложенные за сутки файлы: строки и сами файлы (вызывается из цикла просрочек и в тестах). */
  async purgeOrphans(now = new Date()) {
    for (const key of await this.files.purgeOrphans(now)) await this.providers.storage.delete(key).catch(() => undefined);
  }

  private sign(id: string, exp: number) { return createHmac('sha256', this.urlKey).update(`${id}.${exp}`).digest('base64url'); }
  private verify(id: string, exp: number, sig: string) {
    const a = Buffer.from(this.sign(id, exp));
    const b = Buffer.from(sig);
    return a.length === b.length && timingSafeEqual(a, b);
  }
}

function clientListDto(t: { id: string; number: number; subject: string; status: ClientTicketListItemDto['status']; service: ClientTicketListItemDto['service']; createdAt: Date; updatedAt: Date }): ClientTicketListItemDto {
  return { id: t.id, number: t.number, subject: t.subject, status: t.status, service: t.service, createdAt: t.createdAt.toISOString(), updatedAt: t.updatedAt.toISOString() };
}

function staffQueueDto(t: { id: string; number: number; subject: string; status: StaffQueueItemDto['status']; account: StaffQueueItemDto['account']; assignee: StaffQueueItemDto['assignee']; waitingSince: Date | null; createdAt: Date; updatedAt: Date }): StaffQueueItemDto {
  return {
    id: t.id, number: t.number, subject: t.subject, status: t.status, account: t.account, assignee: t.assignee,
    waitingSince: iso(t.waitingSince), createdAt: t.createdAt.toISOString(), updatedAt: t.updatedAt.toISOString(),
  };
}
