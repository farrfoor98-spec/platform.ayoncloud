/**
 * Вложения обращений (spec support → Attachments; design, решение 7): формат — по содержимому файла, не по имени.
 */
import { AppError } from '@ayon/lib-errors';
import { ATTACHMENT_MAX_BYTES, ATTACHMENTS_PER_MESSAGE, type AttachmentKind } from '@ayon/types';

/** Сколько первых байтов нужно attachmentKind. */
export const ATTACHMENT_SNIFF_BYTES = 8192;

const startsWith = (head: Uint8Array, sig: number[]) => sig.every((b, i) => head[i] === b);

/** Текст: валидный UTF-8 без нулевых байтов. Обрезанный на границе символ в конце окна допускается. */
function isText(head: Uint8Array): boolean {
  if (head.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(head);
    return true;
  } catch {
    // последние 1–3 байта могут быть началом многобайтового символа, разрезанного окном
    for (let cut = 1; cut <= 3 && cut < head.length; cut++) {
      try { new TextDecoder('utf-8', { fatal: true }).decode(head.subarray(0, head.length - cut)); return true; } catch { /* дальше */ }
    }
    return false;
  }
}

/**
 * Формат по первым байтам. PNG, JPG, PDF — по сигнатуре; текст — TXT или LOG по расширению имени (оба безопасны).
 * Всё остальное, включая пустой файл, → null.
 */
export function attachmentKind(head: Uint8Array, fileName: string): AttachmentKind | null {
  if (!head.length) return null;
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (startsWith(head, [0xff, 0xd8, 0xff])) return 'jpg';
  if (startsWith(head, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'pdf'; // %PDF-
  if (isText(head)) return /\.log$/i.test(fileName) ? 'log' : 'txt';
  return null;
}

/** MIME для отдачи файла. */
export const attachmentMime: Record<AttachmentKind, string> = {
  png: 'image/png', jpg: 'image/jpeg', pdf: 'application/pdf', txt: 'text/plain; charset=utf-8', log: 'text/plain; charset=utf-8',
};

/** Проверка загрузки: размер и формат. Ошибки — attachment_too_large 413 и attachment_type 422. */
export function assertAttachment(head: Uint8Array, size: number, fileName: string): AttachmentKind {
  if (size > ATTACHMENT_MAX_BYTES) throw new AppError('attachment_too_large', 'attachment_too_large', 413);
  const kind = attachmentKind(head, fileName);
  if (!kind) throw new AppError('attachment_type', 'attachment_type', 422);
  return kind;
}

/** Не больше 5 файлов в сообщении. */
export function assertAttachmentCount(n: number): void {
  if (n > ATTACHMENTS_PER_MESSAGE) throw new AppError('attachment_limit', 'attachment_limit', 422, { fields: { attachmentIds: 'attachment_limit' } });
}

/** Имя файла для показа и заголовка: без пути и управляющих символов, до 200 символов. */
export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const clean = base.replace(/[\u0000-\u001f\u007f"]/g, '').trim();
  return (clean || 'file').slice(0, 200);
}
