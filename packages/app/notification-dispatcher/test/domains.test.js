// openspec/changes/add-domain-ordering/specs/domains: Expiry reminders, Auto-renewal, One of two names taken;
// design, решение 10. Обработчики — на подменённом чтении, шаблоны — без сети.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { HANDLERS } = require('../dist/handlers/index.js');
const { renderMail, renderStaff, SUBJECT_MAX } = require('../dist/templates/index.js');

const urls = { app: 'https://my.ayon.tj', admin: 'https://admin.ayon.tj' };
const now = new Date('2027-11-30T09:00:00Z');
const owners = [{ userId: 'u1', email: 'owner@example.com', locale: 'ru' }];
const domain = (over = {}) => ({
  domainId: 'd1', fqdn: 'pamir-trade.tj', accountId: 'a1', serviceStatus: 'active', expiresAt: new Date('2027-12-14T09:00:00Z'),
  renewPrice: 15000, renewalPaid: false, openInvoiceId: null, ...over,
});
const deps = (over = {}) => ({
  owners: async () => owners,
  domain: async () => domain(),
  service: async () => ({ serviceId: 's1', name: 'pamir-trade.com.tj', ipv4: null, accountId: 'a1' }),
  task: async () => ({ taskId: 't1', state: 'waiting_human', dueAt: new Date(), serviceName: 'pamir-trade.tj', planName: '.tj', regionName: null, action: 'create', serviceKind: 'domain' }),
  ...over,
});
const ev = (kind, aggregateId, payload = {}) => ({ id: 'e1', kind, aggregateId, payload });
/** Данные владельца и секреты: ИНН, паспорт, телефон, адрес. */
const PRIVATE = /passport|паспорт|taxId|ИНН|phone|телефон|\+992|legalAddress|registrant/i;
const hrefs = (m) => [...m.html.matchAll(/href="([^"]+)"/g)].map((x) => x[1]);

test('domain-expiring: email with name, date and renewal price; link to the domain', async () => {
  const msgs = await HANDLERS['domain-expiring'](ev('domain-expiring', 'd1', { domainId: 'd1', days: 14, invoiceId: null }), deps(), now);
  assert.deepEqual(msgs.map((m) => [m.channel, m.recipient, m.template]), [['email', 'user:u1', 'domain-expiring']]);
  assert.doesNotMatch(JSON.stringify(msgs[0].data), PRIVATE);
  const mail = renderMail(msgs[0], urls);
  assert.equal(mail.subject, 'pamir-trade.tj истекает 14.12.2027');
  assert.match(mail.text, /150\sсомони/);
  assert.deepEqual(hrefs(mail), ['https://my.ayon.tj/domains/d1']);
});

test('domain-expiring: open renewal invoice → button leads to the invoice', async () => {
  const msgs = await HANDLERS['domain-expiring'](ev('domain-expiring', 'd1'), deps({ domain: async () => domain({ openInvoiceId: 'inv-9' }) }), now);
  assert.deepEqual(hrefs(renderMail(msgs[0], urls)), ['https://my.ayon.tj/invoices/inv-9']);
});

test('Already renewed: paid renewal, new date beyond 30 days or inactive domain → no email', async () => {
  const run = (d) => HANDLERS['domain-expiring'](ev('domain-expiring', 'd1'), deps({ domain: async () => domain(d) }), now);
  assert.deepEqual(await run({ renewalPaid: true }), []);
  assert.deepEqual(await run({ expiresAt: new Date('2028-12-14T09:00:00Z') }), []);
  assert.deepEqual(await run({ serviceStatus: 'terminated' }), []);
  assert.deepEqual(await HANDLERS['domain-expiring'](ev('domain-expiring', 'd1'), deps({ domain: async () => null }), now), []);
});

test('domain-renewing: «Домен … продлевается» with the charged amount', async () => {
  const msgs = await HANDLERS['domain-renewing'](ev('domain-renewing', 'd1', { domainId: 'd1', fqdn: 'pamir-trade.com.tj', amount: 9500 }), deps({ domain: async () => domain({ fqdn: 'pamir-trade.com.tj' }) }));
  assert.deepEqual(msgs[0].data, { domain: 'pamir-trade.com.tj', amountDirams: 9500, domainId: 'd1' });
  const mail = renderMail(msgs[0], urls);
  assert.equal(mail.subject, 'Домен pamir-trade.com.tj продлевается');
  assert.match(mail.text, /95\sсомони/);
  assert.deepEqual(hrefs(mail), ['https://my.ayon.tj/domains/d1']);
});

test('domain-registration-failed: amount back to balance, link to domain search, no owner data', async () => {
  const msgs = await HANDLERS['domain-registration-failed'](ev('domain-registration-failed', 's1', { serviceId: 's1', fqdn: 'pamir-trade.com.tj', amount: 9500 }), deps());
  assert.deepEqual(msgs[0].data, { domain: 'pamir-trade.com.tj', amountDirams: 9500 });
  const mail = renderMail(msgs[0], urls);
  assert.equal(mail.subject, 'Не удалось зарегистрировать pamir-trade.com.tj');
  assert.match(mail.text, /95\sсомони/);
  assert.deepEqual(hrefs(mail), ['https://my.ayon.tj/domains']);
  assert.doesNotMatch(mail.html, PRIVATE);
});

test('subjects stay within 60 characters for a 63-letter name in every language', () => {
  const long = `${'a'.repeat(63)}.com.tj`;
  const owner = (template, data, locale) => ({ channel: 'email', recipient: 'user:u1', to: 'c@example.com', locale, template, data });
  for (const locale of ['ru', 'tg', 'en']) {
    for (const m of [
      owner('domain-expiring', { domain: long, expiresAt: new Date(), renewPriceDirams: 15000, domainId: 'd1', invoiceId: null }, locale),
      owner('domain-renewing', { domain: long, amountDirams: 9500, domainId: 'd1' }, locale),
      owner('domain-registration-failed', { domain: long, amountDirams: 9500 }, locale),
    ]) {
      const r = renderMail(m, urls);
      assert.ok(r.subject.length <= SUBJECT_MAX, `${locale}: "${r.subject}" is ${r.subject.length}`);
    }
  }
});

test('staff Telegram: domain task shows its type and name instead of plan and region', async () => {
  const [m] = await HANDLERS['provisioning-task-waiting'](ev('provisioning-task-waiting', 't1'), deps());
  assert.deepEqual(m.data.domain, { kind: 'register', fqdn: 'pamir-trade.tj' });
  const text = renderStaff(m, urls, now);
  assert.match(text, /^Новая задача по домену: Регистрация pamir-trade\.tj, срок до /);
  assert.match(text, /https:\/\/admin\.ayon\.tj\/provisioning$/);
  const server = await HANDLERS['provisioning-task-waiting'](ev('provisioning-task-waiting', 't1'), deps({ task: async () => ({ taskId: 't1', state: 'waiting_human', dueAt: null, serviceName: 'web-01', planName: 'VPS-2', regionName: 'Душанбе', action: 'create', serviceKind: 'vps' }) }));
  assert.equal(server[0].data.domain, undefined);
  assert.match(renderStaff(server[0], urls, now), /^Новая выдача: VPS-2, Душанбе/);
});
