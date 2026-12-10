// Правила spec billing (openspec/changes/add-manual-billing).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const d = require('../dist/index.js');

test('к оплате — сумма счёта минус баланс', () => {
  assert.equal(d.amountDue(62415, 0), 62415);
  assert.equal(d.amountDue(62415, 50000), 12415);
});

test('баланс больше счёта — к оплате 0', () => {
  assert.equal(d.amountDue(62415, 70000), 0);
});

test('отрицательный баланс не увеличивает сумму к оплате', () => {
  assert.equal(d.amountDue(62415, -1000), 62415);
});

test('счёт закрывается, когда баланса хватает', () => {
  assert.equal(d.canSettle(62415, 50000), false);
  assert.equal(d.canSettle(62415, 62415), true);
  assert.equal(d.canSettle(62415, 70000), true);
});
