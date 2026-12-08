// Правила spec regions (openspec/changes/add-regions).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const d = require('../dist/index.js');

test('order in a live region is allowed', () => assert.doesNotThrow(() => d.assertRegionOrderable({ status: 'live' })));
for (const status of ['build', 'plan', 'off']) {
  test(`order in a ${status} region is rejected`, () =>
    assert.throws(() => d.assertRegionOrderable({ status }), { code: 'region_unavailable', status: 422, message: 'Регион пока недоступен для заказа' }));
}
test('unknown region is rejected', () => assert.throws(() => d.assertRegionOrderable(null), { code: 'region_unavailable' }));

test('only off is hidden from clients', () => {
  assert.equal(d.isRegionVisibleToClients('off'), false);
  for (const s of ['live', 'build', 'plan']) assert.equal(d.isRegionVisibleToClients(s), true);
});

test('launch note is shown only for build and plan', () => {
  assert.equal(d.clientLaunchNote('build', 'Запуск весной 2027'), 'Запуск весной 2027');
  assert.equal(d.clientLaunchNote('plan', 'Запуск весной 2027'), 'Запуск весной 2027');
  assert.equal(d.clientLaunchNote('live', 'Запуск весной 2027'), null);
  assert.equal(d.clientLaunchNote('off', 'Запуск весной 2027'), null);
});
test('empty launch note becomes null', () => {
  assert.equal(d.normalizeLaunchNote('   '), null);
  assert.equal(d.normalizeLaunchNote(null), null);
  assert.equal(d.normalizeLaunchNote(' Запуск весной 2027 '), 'Запуск весной 2027');
});
