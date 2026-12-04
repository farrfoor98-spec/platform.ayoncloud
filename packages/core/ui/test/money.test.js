// Сценарии из openspec/changes/add-ui-kit/specs/ui-kit/spec.md → Requirement: Money display
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatMoney } from '../dist/lib/money.js';

const nbsp = ' ';
test('amount with dirams', () => assert.equal(formatMoney(62415), `624,15${nbsp}сомони`));
test('whole amount', () => assert.equal(formatMoney(1428000), `14${nbsp}280${nbsp}сомони`));
test('negative amount uses minus sign', () => assert.equal(formatMoney(-2800), `−28${nbsp}сомони`));
test('tajik unit', () => assert.equal(formatMoney(9500, 'tg'), `95${nbsp}сомонӣ`));
test('english separators', () => assert.equal(formatMoney(1428015, 'en'), `14,280.15${nbsp}somoni`));
test('rejects non-integer', () => assert.throws(() => formatMoney(10.5)));
