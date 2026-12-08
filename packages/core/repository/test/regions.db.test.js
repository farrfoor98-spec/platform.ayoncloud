// Интеграционные тесты регионов на Postgres (база ayon_test).
// Сценарии: openspec/changes/add-regions/specs/regions.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { and, eq } = require('drizzle-orm');
const { regions, outboxEvents, auditLog } = require('@ayon/db');
const { UsersRepository, RegionsRepository } = require('../dist/index.js');
const { setup, randomEmail } = require('./_db.js');

let db, repo, adminId;
const ids = {};

before(async () => {
  let crypto;
  ({ db, crypto } = await setup());
  repo = new RegionsRepository(db);
  adminId = await new UsersRepository(db, crypto).createStaff({ fullName: 'Админ', email: randomEmail(), role: 'admin', tempPassword: 'temporary-adm-01', actorId: null });
  // Свои регионы со случайными id, чтобы прогоны не мешали друг другу.
  const sfx = randomBytes(4).toString('hex');
  const rows = [
    ['plan', 'Бохтар', 1, 'Запуск в 2028'],
    ['off', 'Кулоб', 2, null],
    ['build', 'Худжанд', 3, 'Запуск весной 2027'],
    ['live', 'Душанбе', 4, 'Старая заметка'],
  ].map(([status, name, sortOrder, launchNote]) => ({ id: `t-${status}-${sfx}`, name, lat: '38.5', lon: '68.7', status, sortOrder, launchNote }));
  for (const r of rows) ids[r.status] = r.id;
  await db.insert(regions).values(rows);
});
after(async () => { await db.$client.end(); });

const mine = (list) => list.filter((r) => Object.values(ids).includes(r.id));
const audit = (id) => db.select().from(auditLog).where(and(eq(auditLog.entity, 'region'), eq(auditLog.entityId, id)));
const events = (id) => db.select().from(outboxEvents).where(and(eq(outboxEvents.kind, 'region-status-changed'), eq(outboxEvents.aggregateId, id)));

test('clients get live → build → plan, without off; coordinates are numbers', async () => {
  const list = mine(await repo.listForClients());
  assert.deepEqual(list.map((r) => r.status), ['live', 'build', 'plan']);
  assert.equal(typeof list[0].lat, 'number');
});

test('launch note is shown to clients only for build and plan', async () => {
  const list = mine(await repo.listForClients());
  assert.equal(list.find((r) => r.status === 'live').launchNote, null);
  assert.equal(list.find((r) => r.status === 'build').launchNote, 'Запуск весной 2027');
  assert.equal(list.find((r) => r.status === 'plan').launchNote, 'Запуск в 2028');
});

test('admin list has every region including off, by sort_order', async () => {
  const list = mine(await repo.listAll());
  assert.deepEqual(list.map((r) => r.status), ['plan', 'off', 'build', 'live']);
});

test('opening a region writes audit and region-status-changed', async () => {
  const r = await repo.update(ids.build, { status: 'live' }, adminId);
  assert.equal(r.status, 'live');
  const a = await audit(ids.build);
  assert.equal(a.length, 1);
  assert.equal(a[0].action, 'region.status.changed');
  assert.equal(a[0].actorId, adminId);
  assert.deepEqual(a[0].meta, { from: 'build', to: 'live' });
  const e = await events(ids.build);
  assert.equal(e.length, 1);
  assert.deepEqual(e[0].payload, { from: 'build', to: 'live' });
  assert.equal(mine(await repo.listForClients()).find((x) => x.id === ids.build).launchNote, null, 'note hidden after launch');
});

test('note-only change writes audit without event; empty note becomes null', async () => {
  await repo.update(ids.plan, { status: 'plan', launchNote: '  ' }, adminId);
  const a = await audit(ids.plan);
  assert.equal(a.length, 1);
  assert.equal(a[0].action, 'region.note.changed');
  assert.equal((await events(ids.plan)).length, 0);
  assert.equal((await repo.byId(ids.plan)).launchNote, null);
});

test('no change writes nothing', async () => {
  await repo.update(ids.off, { status: 'off' }, adminId);
  await repo.update(ids.off, { status: 'off', launchNote: null }, adminId);
  assert.equal((await audit(ids.off)).length, 0);
  assert.equal((await events(ids.off)).length, 0);
});

test('unknown region is 404', async () => {
  await assert.rejects(repo.update('no-such-region', { status: 'live' }, adminId), { code: 'not_found', status: 404 });
});
