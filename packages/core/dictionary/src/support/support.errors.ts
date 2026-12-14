import type { SupportErrorCode } from '@ayon/types';
import type { Dict } from '../shared';

// ---- Поддержка (change add-support-tickets). Тексты — точные формулировки из specs/support.

export const supportErrorText: Dict<SupportErrorCode> = {
  ticket_not_found: { ru: 'Обращение не найдено', tg: 'Муроҷиат ёфт нашуд', en: 'Ticket not found' },
  ticket_closed: { ru: 'Обращение закрыто. Создайте новое', tg: 'Муроҷиат баста шуд. Муроҷиати нав созед', en: 'The ticket is closed. Create a new one' },
  ticket_service_invalid: { ru: 'Услуга не найдена', tg: 'Хизмат ёфт нашуд', en: 'Service not found' },
  ticket_subject_length: { ru: 'Тема — от 5 до 120 символов', tg: 'Мавзӯъ — аз 5 то 120 аломат', en: 'Subject must be 5 to 120 characters' },
  ticket_text_length: { ru: 'Напишите сообщение — до 10 000 символов', tg: 'Паём нависед — то 10 000 аломат', en: 'Write a message — up to 10,000 characters' },
  attachment_too_large: { ru: 'Файл больше 10 МБ', tg: 'Файл аз 10 МБ калон аст', en: 'The file is larger than 10 MB' },
  attachment_type: { ru: 'Можно прикладывать PNG, JPG, PDF, TXT и LOG', tg: 'Танҳо PNG, JPG, PDF, TXT ва LOG замима кардан мумкин аст', en: 'You can attach PNG, JPG, PDF, TXT and LOG files' },
  attachment_limit: { ru: 'Не больше 5 файлов в сообщении', tg: 'На зиёда аз 5 файл дар як паём', en: 'No more than 5 files per message' },
  attachment_invalid: { ru: 'Файл не найден — приложите его заново', tg: 'Файл ёфт нашуд — онро аз нав замима кунед', en: 'File not found — attach it again' },
  attachment_not_found: { ru: 'Файл не найден', tg: 'Файл ёфт нашуд', en: 'File not found' },
  attachment_link_expired: { ru: 'Ссылка устарела — откройте обращение заново', tg: 'Пайванд кӯҳна шуд — муроҷиатро аз нав кушоед', en: 'The link has expired — open the ticket again' },
  assignee_invalid: { ru: 'Назначить можно только инженера или администратора', tg: 'Танҳо муҳандис ё администраторро таъин кардан мумкин аст', en: 'Only an engineer or administrator can be assigned' },
};
