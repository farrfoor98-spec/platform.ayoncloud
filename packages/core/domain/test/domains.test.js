// Правила spec domains (имя, статус, DNS-записи, серверы имён, данные владельца, напоминания) — change add-domain-ordering.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const d = require('../dist/index.js');

const DAY = 86_400_000;
const now = new Date('2026-12-14T09:00:00Z');
const inDays = (n) => new Date(now.getTime() + n * DAY);

// ---- Domain name rules
test('Name with uppercase and zone → label without zone', () => assert.equal(d.normalizeDomainName('  Pamir-Trade.TJ '), 'pamir-trade'));
test('.com.tj zone is stripped whole', () => assert.equal(d.normalizeDomainName('pamir.com.tj'), 'pamir'));
test('name without zone is accepted', () => assert.equal(d.normalizeDomainName('ayon'), 'ayon'));
test('Leading hyphen → domain_name_invalid', () => assert.throws(() => d.normalizeDomainName('-pamir'), { code: 'domain_name_invalid', status: 400 }));
test('trailing hyphen, 1 char, 64 chars, underscore → domain_name_invalid', () => {
  for (const s of ['pamir-', 'a', 'a'.repeat(64), 'pa_mir', 'памир']) assert.throws(() => d.normalizeDomainName(s), { code: 'domain_name_invalid' }, s);
});
test('63 chars is accepted', () => assert.equal(d.normalizeDomainName('a'.repeat(63)), 'a'.repeat(63)));
test('Unknown zone → domain_zone_unsupported', () => assert.throws(() => d.normalizeDomainName('pamir.ru'), { code: 'domain_zone_unsupported' }));
test('zoneOf and deleted names', () => {
  assert.equal(d.zoneOf('pamir.com.tj'), '.com.tj');
  assert.equal(d.zoneOf('pamir.tj'), '.tj');
  const del = d.deletedFqdn('pamir.tj', 'abc');
  assert.ok(d.isDeletedFqdn(del));
  assert.equal(d.displayFqdn(del), 'pamir.tj');
});

// ---- Domain lifecycle
test('status table', () => {
  const s = (serviceStatus, expiresAt) => d.domainStatus({ serviceStatus, expiresAt }, now);
  assert.equal(s('pending', null), 'registering');
  assert.equal(s('provisioning', null), 'registering');
  assert.equal(s('failed', null), 'not_registered');
  assert.equal(s('terminated', inDays(-100)), 'deleted');
  assert.equal(s('active', inDays(200)), 'active');
  assert.equal(s('active', inDays(31)), 'active');
  assert.equal(s('active', inDays(30)), 'expiring');
  assert.equal(s('active', inDays(-1)), 'expired');
});
test('Expiring soon: 20 days → expiring, renewable, 20 days left', () => {
  const st = d.domainStatus({ serviceStatus: 'active', expiresAt: inDays(20) }, now);
  assert.equal(st, 'expiring');
  assert.ok(d.canRenewDomain(st));
  assert.equal(d.daysUntil(inDays(20), now), 20);
  assert.ok(!d.canRenewDomain('deleted'));
  assert.ok(!d.canRenewDomain('registering'));
});

// ---- DNS records
const rec = (o) => ({ ttl: 3600, ...o });
test('CNAME on the root → cname_root', () => assert.deepEqual(d.validateRecord(rec({ type: 'CNAME', name: '@', value: 'shop.example.tj' }), []), { ok: false, reason: 'cname_root' }));
test('CNAME next to another record → cname_conflict', () => {
  const existing = [{ id: '1', type: 'A', name: 'shop' }];
  assert.deepEqual(d.validateRecord(rec({ type: 'CNAME', name: 'shop', value: 'x.example.tj' }), existing), { ok: false, reason: 'cname_conflict' });
  const withCname = [{ id: '2', type: 'CNAME', name: 'www' }];
  assert.deepEqual(d.validateRecord(rec({ type: 'TXT', name: 'WWW', value: 'v' }), withCname), { ok: false, reason: 'cname_conflict' });
  assert.equal(d.validateRecord(rec({ type: 'CNAME', name: 'www', value: 'y.example.tj' }), withCname, '2').ok, true, 'editing itself is fine');
});
test('Invalid IPv4 / IPv6', () => {
  assert.deepEqual(d.validateRecord(rec({ type: 'A', name: 'shop', value: '203.0.113' }), []), { ok: false, reason: 'ipv4' });
  assert.deepEqual(d.validateRecord(rec({ type: 'AAAA', name: 'shop', value: '203.0.113.10' }), []), { ok: false, reason: 'ipv6' });
  assert.equal(d.validateRecord(rec({ type: 'AAAA', name: 'shop', value: '2001:DB8::1' }), []).record.value, '2001:db8::1');
});
test('MX without priority or 70000 → mx_priority', () => {
  assert.deepEqual(d.validateRecord(rec({ type: 'MX', name: '@', value: 'mail.example.tj' }), []), { ok: false, reason: 'mx_priority' });
  assert.deepEqual(d.validateRecord(rec({ type: 'MX', name: '@', value: 'mail.example.tj', priority: 70000 }), []), { ok: false, reason: 'mx_priority' });
  const ok = d.validateRecord(rec({ type: 'MX', name: '', value: 'Mail.Example.tj.', priority: 10 }), []);
  assert.deepEqual(ok.record, { type: 'MX', name: '@', value: 'mail.example.tj', ttl: 3600, priority: 10 });
});
test('TXT too long → txt_length; 2048 is fine', () => {
  assert.deepEqual(d.validateRecord(rec({ type: 'TXT', name: '@', value: 'x'.repeat(2049) }), []), { ok: false, reason: 'txt_length' });
  assert.equal(d.validateRecord(rec({ type: 'TXT', name: '_dmarc', value: 'x'.repeat(2048) }), []).ok, true);
});
test('A record shop → 203.0.113.40 is valid, priority dropped', () => {
  assert.deepEqual(d.validateRecord(rec({ type: 'A', name: 'Shop', value: '203.0.113.40', priority: 5 }), []).record, { type: 'A', name: 'shop', value: '203.0.113.40', ttl: 3600, priority: null });
});
test('TTL outside 300/3600/86400 → ttl; bad name → name; empty value → value', () => {
  assert.deepEqual(d.validateRecord({ type: 'A', name: 'a', value: '203.0.113.1', ttl: 60 }, []), { ok: false, reason: 'ttl' });
  assert.deepEqual(d.validateRecord(rec({ type: 'A', name: 'bad name', value: '203.0.113.1' }), []), { ok: false, reason: 'name' });
  assert.deepEqual(d.validateRecord(rec({ type: 'TXT', name: 'a', value: '  ' }), []), { ok: false, reason: 'value' });
  assert.deepEqual(d.validateRecord(rec({ type: 'CNAME', name: 'a', value: 'nodot' }), []), { ok: false, reason: 'hostname' });
});

// ---- Custom nameservers
test('2–4 distinct host names', () => {
  assert.deepEqual(d.validateNameservers(['NS1.hosting.example.', 'ns2.hosting.example']), { ok: true, hosts: ['ns1.hosting.example', 'ns2.hosting.example'] });
  assert.equal(d.validateNameservers(['ns1.hosting.example']).ok, false, 'one');
  assert.equal(d.validateNameservers(['a.x.tj', 'b.x.tj', 'c.x.tj', 'd.x.tj', 'e.x.tj']).ok, false, 'five');
  assert.equal(d.validateNameservers(['a.x.tj', 'A.x.tj']).ok, false, 'duplicate');
  assert.ok(d.usesAyonNameservers(['ns2.ayon.tj', 'ns1.ayon.tj']));
  assert.ok(!d.usesAyonNameservers(['ns1.hosting.example', 'ns2.hosting.example']));
});

// ---- Registrant data
const company = { kind: 'company', name: 'Памир Трейд', taxId: null, legalAddress: 'Душанбе', ownerFullName: 'Рахимов', ownerPhone: '+992900000000', passport: null };
test('Company without TIN → missing tax_id', () => assert.deepEqual(d.registrantContact(company), { ok: false, missing: ['tax_id'] }));
test('Company with TIN and address → contact', () => {
  const r = d.registrantContact({ ...company, taxId: '123456789' });
  assert.equal(r.ok, true);
  assert.equal(r.contact.taxId, '123456789');
});
test('Person without passport → missing passport; complete person → contact', () => {
  const person = { kind: 'person', name: 'Рахимов', taxId: null, legalAddress: null, ownerFullName: 'Рахимов Алишер', ownerPhone: '+992900000000', passport: null };
  assert.deepEqual(d.registrantContact(person), { ok: false, missing: ['passport'] });
  const passport = { passportNumber: 'A1234567', issuedBy: 'ОВД', issuedAt: '2020-01-01', birthDate: '1990-01-01' };
  assert.equal(d.registrantContact({ ...person, passport }).contact.kind, 'person');
});

// ---- Reminders and auto-renewal
test('reminder thresholds', () => {
  assert.equal(d.reminderToSend(20, null), 30);
  assert.equal(d.reminderToSend(14, 30), 14);
  assert.equal(d.reminderToSend(14, 14), null, 'already reminded at 14');
  assert.equal(d.reminderToSend(2, 14), 3);
  assert.equal(d.reminderToSend(40, null), null);
  assert.equal(d.reminderToSend(0, null), null, 'expired');
});
test('auto-renew window and expiry checks', () => {
  assert.ok(d.isAutoRenewDue(14));
  assert.ok(!d.isAutoRenewDue(15));
  assert.ok(!d.isAutoRenewDue(0));
  assert.ok(!d.isValidNewExpiry(inDays(10), inDays(20), now), 'Date in the past relative to current expiry');
  assert.ok(d.isValidNewExpiry(inDays(385), inDays(20), now));
  assert.ok(d.isValidNewExpiry(inDays(365), null, now));
  assert.equal(d.nextExpiryGuess(inDays(20), now).toISOString(), new Date('2028-01-03T09:00:00Z').toISOString());
});
