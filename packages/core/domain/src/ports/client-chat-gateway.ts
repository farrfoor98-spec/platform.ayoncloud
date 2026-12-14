/**
 * Порт личных сообщений клиенту в Telegram (change add-2fa): коды входа и ответы бота при привязке.
 * Реализации: client-chat-dev (пишет в лог), client-chat-telegram (Bot API sendMessage, тот же бот, что у сотрудников).
 * Выбор — переменная CLIENT_CHAT_PROVIDER в packages/app/api/src/composition/providers.ts.
 * Ошибка доставки — ChannelError из ./mail-gateway.
 */
export interface ClientChatGateway {
  readonly id: string;
  /** Обычный текст, без разметки. chatId — идентификатор личного чата с ботом. */
  sendToChat(message: { chatId: string; text: string }): Promise<{ messageId: string }>;
}
