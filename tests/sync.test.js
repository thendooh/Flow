import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = {
  getItem(k) { return mem[k] ?? null; },
  setItem(k, v) { mem[k] = String(v); },
  removeItem(k) { delete mem[k]; },
};

const { parseStatement } = await import('../src/parser/statementParser.js');
const { getState, addTransaction, addTransactionsBatch, mergeBackup, eraseAll } = await import('../src/data/store.js');

const FLOWBUDGET_CSV = `id,occurred_at,amount,currency,merchant,category,source,account_label,note,status,predicted_category,prediction_confidence
tx-101,2026-12-20T10:15:00.000Z,185.5,ZAR,Uber Eats,Eating out,wallet,Apple Pay,"Lunch, with team",labeled,Eating out,0.91
tx-102,2026-12-20T14:00:00.000Z,45,ZAR,Coffee Co,,manual,Cash,,unlabeled,Eating out,0.55
tx-103,2026-12-20T14:10:00.000Z,45,ZAR,Coffee Co,Treats,quick,Card,Second cup,labeled,Eating out,0.55`;

test('parseStatement detects and parses FlowBudget exported CSV with full metadata', () => {
  const res = parseStatement(FLOWBUDGET_CSV, { filename: 'flowbudget-2026-12-23.csv' });
  assert.equal(res.format, 'flowbudget-csv');
  assert.equal(res.bank, 'FlowBudget export');
  assert.equal(res.transactions.length, 3);
  assert.equal(res.skipped, 0);

  assert.equal(res.transactions[0].id, 'tx-101');
  assert.equal(res.transactions[0].amount, 185.5);
  assert.equal(res.transactions[0].merchant, 'Uber Eats');
  assert.equal(res.transactions[0].category, 'Eating out');
  assert.equal(res.transactions[0].source, 'wallet');
  assert.equal(res.transactions[0].account_label, 'Apple Pay');
  assert.equal(res.transactions[0].note, 'Lunch, with team');
  assert.equal(res.transactions[0].occurred_at, '2026-12-20T10:15:00.000Z');
  assert.equal(res.transactions[1].category, null);
});

test('re-importing FlowBudget CSV twice produces zero duplicates and keeps distinct IDs 10 min apart', () => {
  eraseAll();
  const parsed = parseStatement(FLOWBUDGET_CSV);
  const first = addTransactionsBatch(parsed.transactions);
  assert.equal(first.added, 3);
  assert.equal(first.merged, 0);
  assert.equal(getState().transactions.length, 3);

  // Custom category "Treats" was auto-created locally
  assert.ok(getState().categories.some((c) => c.name === 'Treats'));

  // Re-importing the exact same CSV merges all 3 by exact ID without duplicating
  const second = addTransactionsBatch(parsed.transactions);
  assert.equal(second.added, 0);
  assert.equal(second.merged, 3);
  assert.equal(getState().transactions.length, 3);
});

test('re-importing FlowBudget CSV enriches an unlabeled local entry with category and note', () => {
  eraseAll();
  addTransaction({
    id: 'tx-102',
    amount: 45,
    merchant: 'Coffee Co',
    occurred_at: '2026-12-20T14:00:00.000Z',
    source: 'manual',
    account_label: 'Cash',
    category: null,
    note: '',
  });
  const localBefore = getState().transactions.find((t) => t.id === 'tx-102');
  assert.equal(localBefore.category, null);

  const enrichedCsv = `id,occurred_at,amount,currency,merchant,category,source,account_label,note,status
tx-102,2026-12-20T14:00:00.000Z,45,ZAR,Coffee Co,Cafe,manual,Cash,Team coffee,labeled`;
  const parsed = parseStatement(enrichedCsv);
  const res = addTransactionsBatch(parsed.transactions);
  assert.equal(res.added, 0);
  assert.equal(res.merged, 1);

  const localAfter = getState().transactions.find((t) => t.id === 'tx-102');
  assert.equal(localAfter.category, 'Cafe');
  assert.equal(localAfter.note, 'Team coffee');
  assert.equal(localAfter.status, 'labeled');
  assert.ok(getState().categories.some((c) => c.name === 'Cafe'));
});

test('mergeBackup merges transactions, custom categories, and recurring rules across browsers', () => {
  eraseAll();
  // Local browser (e.g. Home Screen) already has 1 purchase + 1 repeat
  addTransaction({
    id: 'home-1',
    amount: 120,
    merchant: 'Checkers',
    category: 'Groceries',
    source: 'wallet',
    occurred_at: '2026-12-19T12:00:00.000Z',
  });

  // Other browser (e.g. Safari or Chrome) backup has 1 overlapping + 1 new entry, custom category, and repeat
  const safariBackup = {
    version: 1,
    categories: [
      { id: 'cat-groceries', name: 'Groceries', icon: 'ShoppingCart', color: '#34C759', monthly_budget: 4000 },
      { id: 'cat-pets', name: 'Pets', icon: 'Dog', color: '#FF9500', monthly_budget: 500 },
    ],
    transactions: [
      { id: 'home-1', amount: 120, merchant: 'Checkers', category: 'Groceries', source: 'wallet', occurred_at: '2026-12-19T12:00:00.000Z' },
      { id: 'safari-2', amount: 340, merchant: 'Absolute Pets', category: 'Pets', source: 'email', occurred_at: '2026-12-21T09:00:00.000Z', note: 'Dog food' },
    ],
    recurring: [
      { id: 'rec-1', merchant: 'Netflix', amount: 199, category: 'Entertainment', account_label: 'Card', day: 10, next_at: '2027-01-10T10:00:00.000Z' },
    ],
    settings: { currency: 'ZAR' },
  };

  const res = mergeBackup(safariBackup);
  assert.equal(res.added, 1);
  assert.equal(res.merged, 1);
  assert.equal(res.categoriesAdded, 1);
  assert.equal(res.recurringAdded, 1);

  const st = getState();
  assert.equal(st.transactions.length, 2);
  assert.ok(st.transactions.some((t) => t.id === 'home-1'));
  assert.ok(st.transactions.some((t) => t.id === 'safari-2' && t.category === 'Pets' && t.note === 'Dog food'));
  assert.ok(st.categories.some((c) => c.name === 'Pets'));
  assert.equal(st.recurring.length, 1);
  assert.equal(st.recurring[0].merchant, 'Netflix');

  // Running mergeBackup again is idempotent
  const second = mergeBackup(safariBackup);
  assert.equal(second.added, 0);
  assert.equal(second.categoriesAdded, 0);
  assert.equal(second.recurringAdded, 0);
});
