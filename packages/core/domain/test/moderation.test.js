// Правила spec account-moderation (openspec/specs/account-moderation).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const d = require('../dist/index.js');

test('pending → approve → approved', () => assert.equal(d.nextReviewStatus('pending', 'approve'), 'approved'));
test('pending → return → returned', () => assert.equal(d.nextReviewStatus('pending', 'return'), 'returned'));
test('returned → resubmit → pending', () => assert.equal(d.nextReviewStatus('returned', 'resubmit'), 'pending'));
test('second decision after approval is rejected', () => assert.throws(() => d.nextReviewStatus('approved', 'return'), { code: 'review_already_decided', status: 409 }));
test('decision on returned account is rejected', () => assert.throws(() => d.nextReviewStatus('returned', 'approve'), { code: 'review_already_decided' }));
test('resubmit while pending is rejected', () => assert.throws(() => d.nextReviewStatus('pending', 'resubmit'), { code: 'profile_locked', status: 409 }));
test('resubmit after approval is rejected', () => assert.throws(() => d.nextReviewStatus('approved', 'resubmit'), { code: 'profile_locked' }));

test('empty comment is rejected', () => assert.throws(() => d.normalizeReviewComment('   '), { code: 'review_comment_required', status: 400 }));
test('9-char comment is rejected', () => assert.throws(() => d.normalizeReviewComment('123456789'), { code: 'review_comment_required' }));
test('10-char comment is trimmed and accepted', () => assert.equal(d.normalizeReviewComment('  1234567890 '), '1234567890'));
test('1001-char comment is rejected', () => assert.throws(() => d.normalizeReviewComment('x'.repeat(1001)), { code: 'review_comment_required' }));

test('returned and approved profiles are editable, pending is not', () => {
  assert.equal(d.canEditProfile('returned'), true);
  assert.equal(d.canEditProfile('pending'), false);
  assert.equal(d.canEditProfile('approved'), true);
});
test('only approved account can order', () => {
  assert.equal(d.canOrder({ reviewStatus: 'approved' }), true);
  assert.throws(() => d.assertCanOrder({ reviewStatus: 'pending' }), { code: 'account_not_approved', status: 403 });
  assert.throws(() => d.assertCanOrder(null), { code: 'account_not_approved' });
});
test('moderator and admin access review routes, engineer does not', () => {
  assert.equal(d.canAccess('staff', 'moderator', { staff: d.MODERATOR_ROLES }), true);
  assert.equal(d.canAccess('staff', 'admin', { staff: d.MODERATOR_ROLES }), true);
  assert.equal(d.canAccess('staff', 'engineer', { staff: d.MODERATOR_ROLES }), false);
  assert.equal(d.canAccess('staff', 'accountant', { staff: d.MODERATOR_ROLES }), false);
});
