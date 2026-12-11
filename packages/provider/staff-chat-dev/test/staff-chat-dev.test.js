// openspec/changes/add-notifications/design.md → решение 4: staff-chat-dev в production не работает.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DevStaffChatGateway } = require('../dist/index.js');

test('refuses to send in production', async () => {
  await assert.rejects(new DevStaffChatGateway({ NODE_ENV: 'production' }).send({ text: 'x' }));
});
test('logs the message in development', async () => {
  const out = [];
  const orig = process.stdout.write;
  process.stdout.write = (s) => { out.push(String(s)); return true; };
  try { await new DevStaffChatGateway({ NODE_ENV: 'development' }).send({ text: 'Новая выдача: VPS-2' }); }
  finally { process.stdout.write = orig; }
  assert.match(out.join(''), /Новая выдача: VPS-2/);
});
