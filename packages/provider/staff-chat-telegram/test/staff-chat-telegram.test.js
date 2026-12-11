// openspec/changes/add-notifications: design решение 4 (классификация ошибок), spec «Retry on temporary failures», «Failed deliveries are visible».
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { TelegramStaffChatGateway } = require('../dist/index.js');

const reply = (status, body) => async () => ({ status, json: async () => body });
const gw = (fetch) => new TelegramStaffChatGateway({ botToken: '123:SECRET', chatId: '-100', fetch });

test('sends plain text to the staff chat and returns message_id', async () => {
  let sent;
  const r = await gw(async (url, init) => { sent = { url, body: JSON.parse(init.body) }; return { status: 200, json: async () => ({ ok: true, result: { message_id: 42 } }) }; })
    .send({ text: 'Новая выдача: VPS-2, Душанбе, срок до 16:09' });
  assert.equal(r.messageId, '42');
  assert.equal(sent.body.chat_id, '-100');
  assert.equal(sent.body.parse_mode, undefined);
  assert.match(sent.url, /\/sendMessage$/);
});
test('429 is temporary', async () => {
  await assert.rejects(gw(reply(429, { ok: false, description: 'Too Many Requests' })).send({ text: 'x' }), (e) => e.permanent === false);
});
test('5xx is temporary', async () => {
  await assert.rejects(gw(reply(502, {})).send({ text: 'x' }), (e) => e.permanent === false);
});
test('403 (bot removed from group) is permanent', async () => {
  await assert.rejects(gw(reply(403, { ok: false, description: 'Forbidden: bot was kicked' })).send({ text: 'x' }), (e) => e.permanent === true && /403/.test(e.message));
});
test('network failure is temporary and the token is not in the error', async () => {
  await assert.rejects(gw(async () => { throw new TypeError('fetch failed 123:SECRET'); }).send({ text: 'x' }), (e) => e.permanent === false && !/SECRET/.test(e.message));
});
test('missing configuration is permanent', async () => {
  await assert.rejects(new TelegramStaffChatGateway({ botToken: '', chatId: '' }).send({ text: 'x' }), (e) => e.permanent === true);
});
