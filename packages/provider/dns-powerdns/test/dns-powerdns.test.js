// PowerDNS: тело запросов и идемпотентность (design, решение 5; spec domains → DNS publication).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PowerDnsProvider, desiredRRSets, txtContent } = require('../dist/index.js');

const zone = {
  fqdn: 'pamir-trade.tj',
  nameservers: ['ns1.ayon.tj', 'ns2.ayon.tj'],
  records: [
    { type: 'A', name: 'shop', value: '203.0.113.40', ttl: 300, priority: null },
    { type: 'CNAME', name: 'www', value: 'shop.pamir-trade.tj', ttl: 3600, priority: null },
    { type: 'MX', name: '@', value: 'mail.pamir-trade.tj', ttl: 3600, priority: 10 },
    { type: 'MX', name: '@', value: 'mail2.pamir-trade.tj', ttl: 3600, priority: 20 },
    { type: 'TXT', name: '@', value: 'v=spf1 -all', ttl: 86400, priority: null },
  ],
};

/** Поддельный PowerDNS: хранит зоны, записывает запросы. */
function fakePdns() {
  const zones = new Map();
  const calls = [];
  const fetch = async (url, init) => {
    const path = new URL(url).pathname.replace('/api/v1/servers/localhost', '');
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method: init.method, path, body, key: init.headers['x-api-key'] });
    const name = decodeURIComponent(path.split('/')[2] ?? '');
    const res = (status, b) => ({ status, json: async () => b });
    if (init.method === 'PUT' && path.endsWith('/notify')) return res(200, { result: 'Notification queued' });
    if (init.method === 'POST') { zones.set(body.name, body.rrsets.map((s) => ({ name: s.name, type: s.type }))); return res(201, {}); }
    if (!zones.has(name)) return res(404, { error: 'Not found' });
    if (init.method === 'GET') return res(200, { rrsets: [{ name, type: 'SOA' }, ...zones.get(name)] });
    if (init.method === 'DELETE') { zones.delete(name); return res(204); }
    if (init.method === 'PATCH') {
      const cur = zones.get(name).filter((s) => !body.rrsets.some((r) => r.name === s.name && r.type === s.type));
      zones.set(name, [...cur, ...body.rrsets.filter((r) => r.changetype === 'REPLACE').map((s) => ({ name: s.name, type: s.type }))]);
      return res(204);
    }
  };
  return { zones, calls, fetch };
}

test('record content: CNAME and MX get trailing dot, TXT is quoted and split', () => {
  const sets = desiredRRSets(zone);
  const by = (n, t) => sets.find((s) => s.name === n && s.type === t);
  assert.deepEqual(by('shop.pamir-trade.tj.', 'A').records, [{ content: '203.0.113.40', disabled: false }]);
  assert.equal(by('shop.pamir-trade.tj.', 'A').ttl, 300);
  assert.deepEqual(by('www.pamir-trade.tj.', 'CNAME').records.map((r) => r.content), ['shop.pamir-trade.tj.']);
  assert.deepEqual(by('pamir-trade.tj.', 'MX').records.map((r) => r.content), ['10 mail.pamir-trade.tj.', '20 mail2.pamir-trade.tj.']);
  assert.deepEqual(by('pamir-trade.tj.', 'TXT').records.map((r) => r.content), ['"v=spf1 -all"']);
  assert.deepEqual(by('pamir-trade.tj.', 'NS').records.map((r) => r.content), ['ns1.ayon.tj.', 'ns2.ayon.tj.']);
  assert.equal(txtContent('a"b'), '"a\\"b"');
  assert.equal(txtContent('x'.repeat(300)).split('" "').length, 2);
});

test('first sync creates the zone, repeated sync sends the same PATCH, removed record is deleted', async () => {
  const pdns = fakePdns();
  const p = new PowerDnsProvider({ apiUrl: 'http://pdns:8081', apiKey: 'secret', fetch: pdns.fetch });
  await p.syncZone(zone);
  assert.deepEqual(pdns.calls.map((c) => c.method), ['GET', 'POST', 'PUT']);
  assert.equal(pdns.calls[1].body.kind, 'Master');
  assert.ok(pdns.calls.every((c) => c.key === 'secret'));

  await p.syncZone(zone);
  await p.syncZone(zone);
  const patches = pdns.calls.filter((c) => c.method === 'PATCH');
  assert.equal(patches.length, 2);
  assert.deepEqual(patches[0].body, patches[1].body, 'idempotent');
  assert.ok(patches[0].body.rrsets.every((s) => s.changetype === 'REPLACE'));

  await p.syncZone({ ...zone, records: zone.records.filter((r) => r.type !== 'CNAME') });
  assert.equal(pdns.calls.at(-1).path, '/zones/pamir-trade.tj./notify', 'NOTIFY after every change');
  const last = pdns.calls.filter((c) => c.method === 'PATCH').at(-1).body.rrsets;
  assert.deepEqual(last.filter((s) => s.changetype === 'DELETE'), [{ name: 'www.pamir-trade.tj.', type: 'CNAME', changetype: 'DELETE' }]);
});

test('deleteZone is fine when the zone is already gone; errors do not leak the key', async () => {
  const pdns = fakePdns();
  const p = new PowerDnsProvider({ apiUrl: 'http://pdns:8081', apiKey: 'secret', fetch: pdns.fetch });
  await p.deleteZone('missing.tj');
  const broken = new PowerDnsProvider({ apiUrl: 'http://pdns:8081', apiKey: 'secret', fetch: async () => ({ status: 500, json: async () => ({}) }) });
  await assert.rejects(broken.syncZone(zone), (e) => /HTTP 500/.test(e.message) && !e.message.includes('secret'));
  await assert.rejects(new PowerDnsProvider({ apiUrl: '', apiKey: '' }).deleteZone('a.tj'), /не настроен/);
});
