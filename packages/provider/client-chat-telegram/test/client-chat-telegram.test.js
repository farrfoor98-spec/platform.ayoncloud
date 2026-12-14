const { test } = require('node:test');
const assert = require('node:assert/strict');
const { TelegramClientChatGateway } = require('../dist/index.js');

test('sends a plain message to the chat and hides the token in errors', async () => {
  const calls = [];
  const ok = new TelegramClientChatGateway({ botToken: 'SECRET', fetch: async (url, init) => { calls.push([url, JSON.parse(init.body)]); return { status: 200, json: async () => ({ ok: true, result: { message_id: 7 } }) }; } });
  assert.deepEqual(await ok.sendToChat({ chatId: '555', text: 'Код 482913' }), { messageId: '7' });
  assert.deepEqual(calls[0][1], { chat_id: '555', text: 'Код 482913', disable_web_page_preview: true });
  const blocked = new TelegramClientChatGateway({ botToken: 'SECRET', fetch: async () => ({ status: 403, json: async () => ({ ok: false, description: 'Forbidden: bot was blocked by the user' }) }) });
  await assert.rejects(blocked.sendToChat({ chatId: '555', text: 'x' }), (e) => e.permanent === true && !e.message.includes('SECRET'));
  const down = new TelegramClientChatGateway({ botToken: 'SECRET', fetch: async () => ({ status: 502, json: async () => ({}) }) });
  await assert.rejects(down.sendToChat({ chatId: '555', text: 'x' }), (e) => e.permanent === false);
});
