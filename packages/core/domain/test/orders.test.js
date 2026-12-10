// Правила spec ordering (openspec/changes/add-vps-ordering).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const d = require('../dist/index.js');

test('Бизнес + резервные копии на 3 месяца со скидкой 5%', () => {
  // 189,00 + 30,00 сомони в месяц × 3 = 657,00; скидка 32,85; к оплате 624,15
  assert.deepEqual(d.quote({ monthly: 18900, months: 3, discountPercent: 5, addonsMonthly: [3000] }), { full: 65700, discount: 3285, total: 62415 });
});

test('скидка округляется вверх, в пользу клиента', () => {
  // 3 × 333 = 999, 5% = 49,95 → 50
  assert.deepEqual(d.quote({ monthly: 333, months: 3, discountPercent: 5, addonsMonthly: [] }), { full: 999, discount: 50, total: 949 });
});

test('цена не в целых дирамах отвергается', () => {
  assert.throws(() => d.quote({ monthly: 189.5, months: 1, discountPercent: 0, addonsMonthly: [] }));
});

test('запрещённые переходы заказа', () => {
  d.assertOrderTransition('draft', 'awaiting_payment');
  d.assertOrderTransition('awaiting_payment', 'paid');
  d.assertOrderTransition('paid', 'provisioning');
  for (const [from, to] of [['paid', 'awaiting_payment'], ['cancelled', 'paid'], ['draft', 'paid'], ['awaiting_payment', 'provisioning']]) {
    assert.throws(() => d.assertOrderTransition(from, to), (e) => e.code === 'invalid_transition');
  }
});

test('номер счёта INV-<год>-<4 цифры>, год по Душанбе', () => {
  assert.equal(d.invoiceLabel(42, new Date('2026-12-10T09:00:00Z')), 'INV-2026-0042');
  assert.equal(d.invoiceLabel(12345, new Date('2026-12-10T09:00:00Z')), 'INV-2026-12345');
  // 31.12.2026 20:00 UTC — в Душанбе уже 1 января 2027
  assert.equal(d.invoiceLabel(7, new Date('2026-12-31T20:00:00Z')), 'INV-2027-0007');
});

test('срок оплаты — через 3 дня', () => {
  assert.equal(d.invoiceDueAt(new Date('2026-12-10T09:00:00Z')).toISOString(), '2026-12-13T09:00:00.000Z');
});
