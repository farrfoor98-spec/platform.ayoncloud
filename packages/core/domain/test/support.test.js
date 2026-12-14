// Правила spec support (статусы, повторное открытие, автозакрытие, ожидание, вложения) — change add-support-tickets.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const d = require('../dist/index.js');

const MIN = 60_000;
const DAY = 86_400_000;
const now = new Date('2026-12-14T09:00:00Z');
const ago = (ms) => new Date(now.getTime() - ms);

// ---- Conversation and statuses
test('staff reply → waiting_client from any status', () => {
  for (const s of ['new', 'in_progress', 'waiting_client', 'resolved']) assert.equal(d.nextTicketStatus(s, 'staff_reply'), 'waiting_client');
});
test('client message → in_progress; reopens resolved; new stays new', () => {
  assert.equal(d.nextTicketStatus('waiting_client', 'client_message'), 'in_progress');
  assert.equal(d.nextTicketStatus('resolved', 'client_message'), 'in_progress');
  assert.equal(d.nextTicketStatus('new', 'client_message'), 'new');
});
test('note does not change status', () => {
  for (const s of ['new', 'in_progress', 'waiting_client', 'resolved']) assert.equal(d.nextTicketStatus(s, 'staff_note'), s);
});
test('resolve, reopen and auto-close', () => {
  assert.equal(d.nextTicketStatus('in_progress', 'staff_resolve'), 'resolved');
  assert.equal(d.nextTicketStatus('resolved', 'staff_reopen'), 'in_progress');
  assert.equal(d.nextTicketStatus('new', 'staff_reopen'), 'new');
  assert.equal(d.nextTicketStatus('waiting_client', 'auto_close'), 'resolved');
  assert.equal(d.nextTicketStatus('in_progress', 'auto_close'), 'in_progress');
});

// ---- Reopen and auto-close
test('client can reply to a ticket resolved 3 days ago, not 20 days ago; boundary 14 days', () => {
  assert.equal(d.canClientReply('resolved', ago(3 * DAY), now), true);
  assert.equal(d.canClientReply('resolved', ago(14 * DAY), now), true);
  assert.equal(d.canClientReply('resolved', ago(14 * DAY + MIN), now), false);
  assert.equal(d.canClientReply('resolved', ago(20 * DAY), now), false);
  assert.equal(d.canClientReply('waiting_client', null, now), true);
  assert.throws(() => d.assertClientCanReply('resolved', ago(20 * DAY), now), { code: 'ticket_closed', status: 409 });
});
test('auto-close only waiting_client after 7 days since staff reply', () => {
  assert.equal(d.isAutoCloseDue('waiting_client', ago(7 * DAY), now), true);
  assert.equal(d.isAutoCloseDue('waiting_client', ago(6 * DAY), now), false);
  assert.equal(d.isAutoCloseDue('in_progress', ago(8 * DAY), now), false);
  assert.equal(d.isAutoCloseDue('waiting_client', null, now), false);
});

// ---- Staff queue
test('waiting longer than 30 minutes is highlighted', () => {
  assert.equal(d.isWaitingTooLong(ago(35 * MIN), now), true);
  assert.equal(d.isWaitingTooLong(ago(30 * MIN), now), false);
  assert.equal(d.isWaitingTooLong(null, now), false);
});

// ---- Attachments
const bytes = (...b) => Uint8Array.from(b);
test('PNG, JPG, PDF by signature regardless of name', () => {
  assert.equal(d.attachmentKind(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0), 'x.txt'), 'png');
  assert.equal(d.attachmentKind(bytes(0xff, 0xd8, 0xff, 0xe0), 'photo'), 'jpg');
  assert.equal(d.attachmentKind(new TextEncoder().encode('%PDF-1.7\n'), 'doc.png'), 'pdf');
});
test('text → txt, .log name → log; Cyrillic UTF-8 is text', () => {
  assert.equal(d.attachmentKind(new TextEncoder().encode('ошибка 502\n'), 'notes.txt'), 'txt');
  assert.equal(d.attachmentKind(new TextEncoder().encode('GET / 502'), 'nginx.LOG'), 'log');
  const cut = new TextEncoder().encode('ж').subarray(0, 1); // разрезанный символ в конце окна
  assert.equal(d.attachmentKind(Uint8Array.from([0x61, ...cut]), 'a.txt'), 'txt');
});
test('.exe renamed to .png, text with a zero byte, empty file → not allowed', () => {
  assert.equal(d.attachmentKind(bytes(0x4d, 0x5a, 0x90, 0x00, 0x03), 'photo.png'), null);
  assert.equal(d.attachmentKind(bytes(0x61, 0x00, 0x62), 'a.txt'), null);
  assert.equal(d.attachmentKind(bytes(), 'a.txt'), null);
  assert.equal(d.attachmentKind(new TextEncoder().encode('<svg onload=alert(1)>'), 'x.svg'), 'txt'); // SVG как текст отдаётся text/plain, не исполняется
  assert.throws(() => d.assertAttachment(bytes(0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00), 10, 'setup.exe'), { code: 'attachment_type', status: 422 });
});
test('size limit 10 MB and 5 files per message', () => {
  assert.throws(() => d.assertAttachment(bytes(0xff, 0xd8, 0xff), 14 * 1024 * 1024, 'a.jpg'), { code: 'attachment_too_large', status: 413 });
  assert.equal(d.assertAttachment(bytes(0xff, 0xd8, 0xff), 10 * 1024 * 1024, 'a.jpg'), 'jpg');
  d.assertAttachmentCount(5);
  assert.throws(() => d.assertAttachmentCount(6), { code: 'attachment_limit' });
});
test('safeFileName strips path and control chars', () => {
  assert.equal(d.safeFileName('C:\\Users\\a\\паспорт.pdf'), 'паспорт.pdf');
  assert.equal(d.safeFileName('../../etc/"pass\nwd"'), 'passwd');
  assert.equal(d.safeFileName(''), 'file');
});
