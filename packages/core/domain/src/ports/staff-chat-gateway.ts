/**
 * Порт сообщений сотрудникам (change add-notifications): одна общая группа сотрудников.
 * Реализации: staff-chat-dev (пишет в лог), staff-chat-telegram (Bot API).
 * Выбор — переменная STAFF_CHAT_PROVIDER в packages/app/api/src/composition/providers.ts.
 * Ошибка — ChannelError из ./mail-gateway.
 */
export interface StaffChatGateway {
  readonly id: string;
  /** Обычный текст, без разметки. */
  send(message: { text: string }): Promise<{ messageId: string }>;
}
