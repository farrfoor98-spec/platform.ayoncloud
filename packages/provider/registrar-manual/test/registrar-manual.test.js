// WHOIS-проверка доступности (spec domains → Availability search; design, решение 8).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:net');
const { ManualRegistrar, parseWhoisAvailability } = require('../dist/index.js');

test('parse: "No match" → free, registration data → taken, empty → unknown', () => {
  assert.equal(parseWhoisAvailability('No match for "PAMIR-TRADE.TJ".\r\n'), true);
  assert.equal(parseWhoisAvailability('%% NOT FOUND\n'), true);
  assert.equal(parseWhoisAvailability('Domain Name: PAMIR.TJ\nRegistrar: AYON\nExpiry Date: 2027-12-14\n'), false);
  assert.equal(parseWhoisAvailability(''), 'unknown');
  assert.equal(parseWhoisAvailability('Quota exceeded, try later'), 'unknown');
});

/** Поддельный WHOIS: отвечает по имени из запроса, считает запросы. */
function fakeWhois(answer, { delayMs = 0 } = {}) {
  const s = { count: 0 };
  s.server = createServer((sock) => {
    sock.setEncoding('utf8');
    sock.on('data', (q) => {
      s.count++;
      setTimeout(() => { if (!sock.destroyed) sock.end(answer(q.trim())); }, delayMs);
    });
    sock.on('error', () => {});
  });
  return new Promise((r) => s.server.listen(0, '127.0.0.1', () => { s.port = s.server.address().port; r(s); }));
}

test('free and taken names; answer is cached', async () => {
  const w = await fakeWhois((q) => (q === 'pamir-trade.tj' ? 'Domain Name: PAMIR-TRADE.TJ\n' : 'No match\n'));
  const r = new ManualRegistrar({ whoisHost: '127.0.0.1', whoisPort: w.port });
  assert.deepEqual(await r.checkAvailability(['pamir-trade.tj', 'pamir-trade.com.tj']), { 'pamir-trade.tj': false, 'pamir-trade.com.tj': true });
  await r.checkAvailability(['pamir-trade.tj']);
  assert.equal(w.count, 2, 'second check comes from cache');
  w.server.close();
});

test('Registry does not answer in time → unknown', async () => {
  const w = await fakeWhois(() => 'No match\n', { delayMs: 500 });
  const r = new ManualRegistrar({ whoisHost: '127.0.0.1', whoisPort: w.port, timeoutMs: 100 });
  assert.deepEqual(await r.checkAvailability(['slow.tj']), { 'slow.tj': 'unknown' });
  w.server.close();
});

test('no WHOIS host or refused connection → unknown; registration waits for a human', async () => {
  assert.deepEqual(await new ManualRegistrar().checkAvailability(['a.tj']), { 'a.tj': 'unknown' });
  assert.deepEqual(await new ManualRegistrar({ whoisHost: '127.0.0.1', whoisPort: 1 }).checkAvailability(['a.tj']), { 'a.tj': 'unknown' });
  assert.deepEqual(await new ManualRegistrar().register(), { status: 'waiting_human' });
});
