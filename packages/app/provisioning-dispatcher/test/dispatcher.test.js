// Обработка dns-changed и цикл продлений (change add-domain-ordering, решения 5 и 9).
// Сценарии продлений на реальной базе — core/repository/test/domains.db.test.js (processRenewals).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { syncDomainZone } = require('../dist/dns.sync.js');
const { startRenewalsLoop, checkDomainRenewals } = require('../dist/renewals.loop.js');

function fakeDns() {
  const calls = [];
  return { calls, id: 'fake', syncZone: async (z) => calls.push(['sync', z]), deleteZone: async (f) => calls.push(['delete', f]) };
}
const zone = (over = {}) => ({ fqdn: 'pamir-trade.tj', nameservers: ['ns1.ayon.tj', 'ns2.ayon.tj'], remove: false, records: [{ type: 'A', name: 'shop', value: '203.0.113.40', ttl: 300, priority: null }], ...over });

test('dns-changed: AYON nameservers → whole zone is synced', async () => {
  const dns = fakeDns();
  assert.equal(await syncDomainZone({ zoneState: async () => zone() }, dns, 'd1'), 'synced');
  assert.deepEqual(dns.calls, [['sync', { fqdn: 'pamir-trade.tj', nameservers: ['ns1.ayon.tj', 'ns2.ayon.tj'], records: zone().records }]]);
});

test('dns-changed: own nameservers or deleted domain → zone is removed; unknown domain → nothing', async () => {
  const dns = fakeDns();
  assert.equal(await syncDomainZone({ zoneState: async () => zone({ remove: true, records: [] }) }, dns, 'd1'), 'deleted');
  assert.equal(await syncDomainZone({ zoneState: async () => null }, dns, 'd2'), 'missing');
  assert.deepEqual(dns.calls, [['delete', 'pamir-trade.tj']]);
});

test('dns-changed: provider error propagates so outbox retries the event', async () => {
  const dns = { id: 'x', syncZone: async () => { throw new Error('PowerDNS: update zone → HTTP 500'); }, deleteZone: async () => {} };
  await assert.rejects(syncDomainZone({ zoneState: async () => zone() }, dns, 'd1'), /HTTP 500/);
});

test('renewals loop: runs at start and on every tick, a failed run does not stop it', async () => {
  let runs = 0;
  const errors = [];
  const domains = { processRenewals: async () => { runs++; if (runs === 2) throw new Error('db down'); return { reminders: 0, autoRenewed: 0, invoices: 0 }; } };
  const stop = startRenewalsLoop(domains, (e) => errors.push(e.message), 20);
  await new Promise((r) => setTimeout(r, 75));
  stop();
  assert.ok(runs >= 3, `runs: ${runs}`);
  assert.deepEqual(errors, ['db down']);
  const now = new Date('2026-12-13T00:00:00Z');
  let seen;
  await checkDomainRenewals({ processRenewals: async (d) => { seen = d; return { reminders: 1, autoRenewed: 0, invoices: 0 }; } }, now);
  assert.equal(seen, now);
});
