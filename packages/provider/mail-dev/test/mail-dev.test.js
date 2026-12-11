// openspec/changes/add-notifications/design.md → решение 4: mail-dev в production не работает и не пишет адрес в лог.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DevMailGateway } = require('../dist/index.js');

const msg = { to: 'client@example.com', subject: 'Сервер web-01 готов', html: '<p>x</p>', text: 'Сервер готов' };

test('refuses to send in production', async () => {
  await assert.rejects(new DevMailGateway({ NODE_ENV: 'production' }).send(msg));
});
test('logs subject and text without the recipient address', async () => {
  const out = [];
  const orig = process.stdout.write;
  process.stdout.write = (s) => { out.push(String(s)); return true; };
  let r;
  try { r = await new DevMailGateway({ NODE_ENV: 'development' }).send(msg); }
  finally { process.stdout.write = orig; }
  assert.match(out.join(''), /Сервер web-01 готов/);
  assert.doesNotMatch(out.join(''), /client@example\.com/);
  assert.match(r.messageId, /^dev-/);
});
