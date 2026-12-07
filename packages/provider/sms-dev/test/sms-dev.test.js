// openspec/changes/archive/2026-12-07-add-auth/design.md → решение 8: sms-dev в production не работает.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DevSmsGateway } = require('../dist/index.js');

test('refuses to send in production', async () => {
  await assert.rejects(new DevSmsGateway({ NODE_ENV: 'production' }).send('+992931234567', 'AYON: код 123456'));
});
test('logs masked phone in development', async () => {
  const out = [];
  const orig = process.stdout.write;
  process.stdout.write = (s) => { out.push(String(s)); return true; };
  try { await new DevSmsGateway({ NODE_ENV: 'development' }).send('+992931234567', 'AYON: код 123456'); }
  finally { process.stdout.write = orig; }
  assert.match(out.join(''), /\+992\*+67: AYON: код 123456/);
  assert.doesNotMatch(out.join(''), /931234567/);
});
