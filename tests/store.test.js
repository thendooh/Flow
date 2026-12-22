import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = {
  getItem(k) { return mem[k] ?? null; },
  setItem(k, v) { mem[k] = String(v); },
  removeItem(k) { delete mem[k]; },
};

const {
  getState,
  addTransaction,
  updateTransaction,
  setRepeat,
  saveCategory,
  deleteCategory,
  recordBackup,
  dismissBackupReminder,
  eraseAll,
  addTransactionsBatch,
} = await import('../src/data/store.js');

test('editing a repeating transaction syncs its recurring rule (Handoff Issue #4)', () => {
  eraseAll();
  const r = addTransaction({ amount: 199, merchant: 'Netflix', category: 'Entertainment', source: 'manual', account_label: 'Card', occurred_at: '2026-12-01T10:00:00.000Z' });
  assert.equal(r.status, 'added');
  setRepeat(r.tx.id, true);

  let st = getState();
  assert.equal(st.recurring.length, 1);
  assert.equal(st.recurring[0].amount, 199);

  updateTransaction(r.tx.id, { amount: 229, merchant: 'Netflix Premium', category: 'Bills', account_label: 'Cash' });
  st = getState();
  assert.equal(st.recurring[0].amount, 229);
  assert.equal(st.recurring[0].merchant, 'Netflix Premium');
  assert.equal(st.recurring[0].category, 'Bills');
  assert.equal(st.recurring[0].account_label, 'Cash');
});

test('renaming and deleting a category updates linked recurring rules (Handoff Issue #3)', () => {
  eraseAll();
  const r = addTransaction({ amount: 149, merchant: 'Spotify', category: 'Entertainment', source: 'manual', occurred_at: '2026-12-02T10:00:00.000Z' });
  setRepeat(r.tx.id, true);

  const ent = getState().categories.find((c) => c.name === 'Entertainment');
  assert.ok(ent);
  saveCategory({ ...ent, name: 'Streaming' });
  assert.equal(getState().recurring[0].category, 'Streaming');

  deleteCategory(ent.id);
  assert.equal(getState().recurring[0].category, null);
});

test('addTransactionsBatch adds fresh items and merges duplicates', () => {
  eraseAll();
  addTransaction({ amount: 85, merchant: 'KFC Rosebank', source: 'wallet', occurred_at: '2026-12-05T12:00:00.000Z' });
  const res = addTransactionsBatch([
    { amount: 85, merchant: 'KFC', source: 'statement', occurred_at: '2026-12-05T10:00:00.000Z' },
    { amount: 300, merchant: 'Checkers', source: 'statement', occurred_at: '2026-12-06T12:00:00.000Z' },
  ]);
  assert.equal(res.merged, 1);
  assert.equal(res.added, 1);
  assert.equal(getState().transactions.length, 2);
});

test('recordBackup and dismissBackupReminder update timestamps', () => {
  eraseAll();
  assert.equal(getState().settings.last_backup_at, null);
  assert.equal(getState().settings.backup_reminder_dismissed_at, null);

  recordBackup();
  assert.ok(getState().settings.last_backup_at);

  dismissBackupReminder();
  assert.ok(getState().settings.backup_reminder_dismissed_at);
});
