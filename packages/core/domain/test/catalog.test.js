// Правила spec catalog (openspec/changes/add-catalog-admin).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const d = require('../dist/index.js');

test('status from two flags and back', () => {
  assert.equal(d.planStatus({ isPublic: true, inStock: true }), 'on_sale');
  assert.equal(d.planStatus({ isPublic: true, inStock: false }), 'on_request');
  assert.equal(d.planStatus({ isPublic: false, inStock: true }), 'withdrawn');
  assert.equal(d.planStatus({ isPublic: false, inStock: false }), 'withdrawn');
  for (const s of ['on_sale', 'on_request', 'withdrawn']) assert.equal(d.planStatus(d.planStatusFlags(s)), s);
});

test('withdrawn plan is not orderable, on request is', () => {
  assert.equal(d.isPlanOrderable('withdrawn'), false);
  assert.equal(d.isPlanOrderable('on_request'), true);
  assert.equal(d.isPlanOrderable('on_sale'), true);
});

test('domain price is per year, server price per month', () => {
  assert.deepEqual(d.planPrice({ kind: 'domain', priceMonthly: 15000 }), { dirams: 15000, per: 'year' });
  assert.deepEqual(d.planPrice({ kind: 'vps', priceMonthly: 18900 }), { dirams: 18900, per: 'month' });
});

test('renew price: plan + addons for servers, renewPrice for domains', () => {
  assert.equal(d.renewPrice({ kind: 'vps', priceMonthly: 18900, specs: {} }, [3000, 1000]), 22900);
  assert.equal(d.renewPrice({ kind: 'domain', priceMonthly: 15000, specs: { renewPrice: 12000 } }), 12000);
});

test('period discount does not apply to domains', () => {
  assert.equal(d.periodDiscountPercent('domain', 15), 0);
  assert.equal(d.periodDiscountPercent('vps', 15), 15);
  assert.equal(d.periodDiscountPercent('dedicated', 15), 15);
});

test('new plan gets active os images, domain gets none', () => {
  const images = [
    { id: 'ubuntu-24.04', group: 'os', isActive: true },
    { id: 'centos-7', group: 'os', isActive: false },
    { id: 'cpanel', group: 'panel', isActive: true },
  ];
  assert.deepEqual(d.defaultOsIds('vps', images), ['ubuntu-24.04']);
  assert.deepEqual(d.defaultOsIds('domain', images), []);
});

test('Price raised while the wizard is open → 409 price_changed with new total', () => {
  assert.throws(() => d.assertCheckout({ status: 'on_sale', serverTotal: 19900, expectedTotal: 18900 }),
    { code: 'price_changed', status: 409, message: 'Цена изменилась: теперь 199 сомони', details: { total: 19900 } });
});

test('Price lowered while the wizard is open → order goes through', () => {
  assert.doesNotThrow(() => d.assertCheckout({ status: 'on_sale', serverTotal: 18900, expectedTotal: 19900 }));
  assert.doesNotThrow(() => d.assertCheckout({ status: 'on_request', serverTotal: 18900, expectedTotal: 18900 }));
});

test('Plan withdrawn while the wizard is open → 409 plan_unavailable', () => {
  assert.throws(() => d.assertCheckout({ status: 'withdrawn', serverTotal: 18900, expectedTotal: 18900 }),
    { code: 'plan_unavailable', status: 409, message: 'Тариф больше не продаётся' });
});

test('price_changed message keeps dirams', () => {
  assert.throws(() => d.assertCheckout({ status: 'on_sale', serverTotal: 62415, expectedTotal: 1 }), { message: 'Цена изменилась: теперь 624,15 сомони' });
});
