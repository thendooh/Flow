import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSeededModel, predict, partialFit, scrubPII, extractFeatures, NUM_BUCKETS } from '../src/ml/naiveBayesClassifier.js';

const LABELS = ['Groceries', 'Transport', 'Eating out', 'Bills', 'Entertainment', 'Health', 'Shopping', 'Savings', 'Other'];

test('scrubPII removes numbers, amounts, accounts, refs', () => {
  const s = scrubPII('FNB R1,249.50 paid from Cheq a/c..123456 card ...5678 ref AB12CD @ Checkers 30Nov 14:05 call 0821234567');
  assert.ok(!/\d/.test(s), s);
  assert.ok(!/1249|123456|5678|ab12cd/.test(s));
  assert.match(s, /checkers/);
});

test('features are numeric buckets only', () => {
  const f = extractFeatures('salt', { merchant: 'Checkers', raw_text: 'x', amount: 10, occurred_at: '2026-11-30T09:00:00' });
  assert.ok(f.buckets.every((b) => Number.isInteger(b) && b >= 0 && b < NUM_BUCKETS));
  assert.deepEqual(f.meta.slice().sort(), ['MORN', 'T1', 'WKDY'].sort());
});

test('seeded model predicts common SA merchants', () => {
  const m = createSeededModel('test-salt');
  const cases = { 'Checkers Sixty60': 'Groceries', 'Uber': 'Transport', 'Nandos Rosebank': 'Eating out', 'Netflix': 'Entertainment', 'Dis-Chem Sandton': 'Health', 'Takealot': 'Shopping', 'Eskom prepaid': 'Bills' };
  for (const [merchant, label] of Object.entries(cases)) {
    const r = predict(m, { merchant, raw_text: '', amount: 100 }, LABELS);
    assert.equal(r.label, label, `${merchant} -> ${r.label} (${r.confidence})`);
  }
});

test('partialFit learns user corrections', () => {
  let m = createSeededModel('s2');
  const ex = { merchant: 'Zebra Lounge', raw_text: '', amount: 300 };
  for (let i = 0; i < 3; i++) m = partialFit(m, ex, 'Entertainment');
  assert.equal(predict(m, ex, LABELS).label, 'Entertainment');
});

test('persisted model contains no plaintext', () => {
  let m = createSeededModel('s3');
  m = partialFit(m, { merchant: 'Secret Merchant Name', raw_text: 'FNB R999.99 @ Secret Merchant Name acc 445566' }, 'Other');
  const json = JSON.stringify(m).toLowerCase();
  for (const w of ['secret', 'merchant', 'checkers', 'uber', 'woolworths', '445566']) assert.ok(!json.includes(w), w);
});
