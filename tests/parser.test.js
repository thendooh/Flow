import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTransactionText, parseAmount, findDuplicate, merchantSimilarity } from '../src/parser/transactionParser.js';

const now = new Date('2026-11-30T16:00:00');
const p = (s) => parseTransactionText(s, { now });

test('parseAmount handles SA formats', () => {
  assert.equal(parseAmount('R1,249.50'), 1249.5);
  assert.equal(parseAmount('R 85.00'), 85);
  assert.equal(parseAmount('ZAR 1 249,50'), 1249.5);
  assert.equal(parseAmount('R-450.00'), 450);
  assert.equal(parseAmount('65'), 65);
});

const cases = [
  ['FNB :-) R1,249.50 paid from Cheq a/c..123456 @ Checkers Sixty60 Rosebank. Avail R5,000.00. 30Nov 14:05', 1249.5, 'Checkers Sixty60 Rosebank', 'FNB'],
  ['Capitec: Purchase of R85.00 at KFC Rosebank from Main Account. Available balance R1,234.56', 85, 'KFC Rosebank', 'Capitec'],
  ['Standard Bank: Purchase R350.00 at Engen Fourways on card ending 1234 at 14:02. Available: R2,100.00', 350, 'Engen Fourways', 'Standard Bank'],
  ['Absa: CHEQ1234, Pur, 30/11/26 POS PURCHASE, R-450.00, SPAR ROSEBANK, Total Avail Bal R3,210.00', 450, 'SPAR Rosebank', 'Absa'],
  ['Nedbank: Card purchase of R120.00 at Pick n Pay Melville with card ...5678 on 30 Nov at 09:12.', 120, 'Pick N Pay Melville', 'Nedbank'],
  ['TymeBank: You spent R89.90 at Woolworths Food. Your balance is R900.00', 89.9, 'Woolworths Food', 'TymeBank'],
  ['Discovery Bank: R250.00 spent at Uber on card ...1234.', 250, 'Uber', 'Discovery Bank'],
  ['Apple Pay: R65.00 at Vida e Caffe', 65, 'Vida E Caffe', 'Apple Pay'],
];
for (const [sms, amt, merch, bank] of cases) {
  test(`parses ${bank}`, () => {
    const r = p(sms);
    assert.equal(r.is_debit, true, JSON.stringify(r));
    assert.equal(r.amount, amt);
    assert.equal(r.merchant, merch);
    assert.equal(r.bank, bank);
  });
}

test('filters non-debits', () => {
  assert.equal(p('Your FNB OTP is 123456. Do not share it.').is_debit, false);
  assert.equal(p('Capitec: R5,000.00 paid into your Main Account from ACME PAYROLL').is_debit, false);
  assert.equal(p('Absa: You have received R300.00 from J Smith').is_debit, false);
  assert.equal(p('FNB: Your available balance is R1,200.00').is_debit, false);
  assert.equal(p('Win R10,000! Apply now for a Nedbank loan. T&Cs apply. Reply STOP to opt out').is_debit, false);
});

test('parses SMS date and time', () => {
  const r = p('FNB :-) R10.00 paid from Cheq a/c..1234 @ Spar. 29Nov 08:30');
  const d = new Date(r.occurred_at);
  assert.equal(d.getDate(), 29);
  assert.equal(d.getHours(), 8);
});

test('5-minute cross-source dedupe', () => {
  const a = { amount: 85, merchant: 'KFC Rosebank', occurred_at: '2026-11-30T12:00:00Z' };
  assert.ok(findDuplicate({ amount: 85, merchant: 'KFC', occurred_at: '2026-11-30T12:04:00Z' }, [a]));
  assert.ok(!findDuplicate({ amount: 85, merchant: 'KFC', occurred_at: '2026-11-30T12:06:00Z' }, [a]));
  assert.ok(!findDuplicate({ amount: 85.01, merchant: 'KFC', occurred_at: '2026-11-30T12:01:00Z' }, [a]));
  assert.ok(!findDuplicate({ amount: 85, merchant: 'Engen', occurred_at: '2026-11-30T12:01:00Z' }, [a]));
  assert.ok(merchantSimilarity('Checkers Sixty60', 'CHECKERS SIXTY 60') >= 0.6);
});

test('Apple Pay Shortcuts text "<amount> at <merchant>"', async () => {
  const { parseAmount: pa } = await import('../src/parser/transactionParser.js');
  const m = /^(.*?)\s+at\s+(.+)$/is.exec('R 1 249,50 at Woolworths at Mall');
  assert.equal(pa(m[1]), 1249.5);
  assert.equal(m[2], 'Woolworths at Mall');
});

test('Apple Pay ?pay= text tolerates a missing space before "at" and NBSP in the amount', async () => {
  globalThis.localStorage ??= { _m: {}, getItem(k) { return this._m[k] ?? null; }, setItem(k, v) { this._m[k] = String(v); } };
  const { ingestPay } = await import('../src/features/connect/intake.js');
  const r = ingestPay('R 250,98at Dis-Chem Douglasdale');
  assert.equal(r.ok, true);
  assert.equal(r.tx.amount, 250.98);
  assert.equal(r.tx.merchant, 'Dis-Chem Douglasdale');
});
