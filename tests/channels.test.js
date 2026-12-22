import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseTransactionText,
  parseEmailOrReceipt,
  cleanNotificationOcr,
  parseQuickExpense,
  parseBatchText,
  findDuplicate,
} from '../src/parser/transactionParser.js';
import { parseStatement, SAMPLE_SA_STATEMENT_CSV } from '../src/parser/statementParser.js';
import { parseIntakeParams, handleIntakeParams } from '../src/features/connect/intake.js';

globalThis.localStorage ??= {
  _m: {},
  getItem(k) { return this._m[k] ?? null; },
  setItem(k, v) { this._m[k] = String(v); },
  removeItem(k) { delete this._m[k]; },
};

const now = new Date('2026-12-20T15:00:00');

test('email parser handles Standard Bank MyUpdates alert', () => {
  const raw = `Subject: Standard Bank MyUpdates - Purchase alert
From: MyUpdates <alerts@standardbank.co.za>
Dear Customer, a purchase of R312.40 was made at Woolworths Food on card ending 4821 on 2026-12-19 at 14:22.
Available balance: R6,480.20
Unsubscribe`;
  const r = parseEmailOrReceipt(raw, { now });
  assert.equal(r.is_debit, true);
  assert.equal(r.amount, 312.4);
  assert.equal(r.merchant, 'Woolworths Food');
  assert.equal(r.bank, 'Standard Bank');
  assert.equal(r.source, 'email');
  assert.equal(r.account_label, 'Standard Bank ··4821');
});

test('email parser picks final Total charged on Uber Eats receipt over subtotal', () => {
  const raw = `Subject: Your Uber Eats order receipt
From: Uber Receipts <noreply@uber.com>
Thanks for ordering from Nando's
Subtotal: R159.50
Delivery fee: R20.00
Tip: R10.00
Total charged: R189.50
Date: 2026-12-18`;
  const r = parseEmailOrReceipt(raw, { now });
  assert.equal(r.is_debit, true);
  assert.equal(r.amount, 189.5);
  assert.match(r.merchant, /Nando|Uber Eats/i);
});

test('email parser handles Takealot, Apple, Netflix, and Checkers Sixty60 receipts', () => {
  const takealot = parseEmailOrReceipt('Subject: Takealot Order Confirmation\nThank you for your order!\nSubtotal: R1,200.00\nGrand Total: R1,299.00', { now });
  assert.equal(takealot.is_debit, true);
  assert.equal(takealot.amount, 1299);
  assert.equal(takealot.merchant, 'Takealot');

  const apple = parseEmailOrReceipt('Subject: Your receipt from Apple\nFrom: Apple <no_reply@email.apple.com>\niCloud+ 200GB\nTotal billed: R59.00', { now });
  assert.equal(apple.is_debit, true);
  assert.equal(apple.amount, 59);
  assert.equal(apple.merchant, 'Apple');

  const netflix = parseEmailOrReceipt('Subject: Your Netflix invoice\nAmount paid: R199.00\nBilled to card ending 9034', { now });
  assert.equal(netflix.is_debit, true);
  assert.equal(netflix.amount, 199);
  assert.equal(netflix.merchant, 'Netflix');

  const sixty = parseEmailOrReceipt('Subject: Checkers Sixty60 tax invoice\nOrder total: R642.50', { now });
  assert.equal(sixty.is_debit, true);
  assert.equal(sixty.amount, 642.5);
  assert.equal(sixty.merchant, 'Checkers Sixty60');
});

test('email parser still filters OTPs, credits, and promos', () => {
  assert.equal(parseEmailOrReceipt('Subject: Your OTP\nYour FNB OTP is 445566. Do not share.', { now }).is_debit, false);
  assert.equal(parseEmailOrReceipt('Subject: Refund\nR250.00 has been refunded to your account.', { now }).is_debit, false);
  assert.equal(parseEmailOrReceipt('Subject: Win R10,000!\nApply now for a loan. T&Cs apply. Unsubscribe', { now }).is_debit, false);
});

test('cleanNotificationOcr strips iOS status bar and notification banner noise', () => {
  const ocr = `09:41\n5G\n88%\nStandard Bank  now\nVirtual card purchase of R420.00 at Takealot on card ending 1234. Avail R3,100.00\nShow less`;
  const cleaned = cleanNotificationOcr(ocr);
  assert.ok(!/^09:41/m.test(cleaned));
  assert.ok(!/\b5G\b/.test(cleaned));
  assert.ok(!/88%/.test(cleaned));
  const r = parseTransactionText(ocr, { now, source: 'ocr' });
  assert.equal(r.is_debit, true);
  assert.equal(r.amount, 420);
  assert.equal(r.merchant, 'Takealot');
  assert.equal(r.bank, 'Standard Bank');
  assert.equal(r.source, 'ocr');
});

test('parseQuickExpense handles natural phrases, payment method, repeats, and notes', () => {
  const a = parseQuickExpense('R185 Uber Eats', { now });
  assert.equal(a.is_debit, true);
  assert.equal(a.amount, 185);
  assert.equal(a.merchant, 'Uber Eats');
  assert.equal(a.account_label, 'Card');
  assert.equal(a.repeats, false);

  const b = parseQuickExpense('45.50 coffee cash #work', { now });
  assert.equal(b.is_debit, true);
  assert.equal(b.amount, 45.5);
  assert.equal(b.merchant, 'Coffee');
  assert.equal(b.account_label, 'Cash');
  assert.equal(b.note, 'work');

  const c = parseQuickExpense('R199 Netflix monthly', { now });
  assert.equal(c.is_debit, true);
  assert.equal(c.amount, 199);
  assert.equal(c.merchant, 'Netflix');
  assert.equal(c.repeats, true);

  const d = parseQuickExpense('uber eats 185', { now });
  assert.equal(d.is_debit, true);
  assert.equal(d.amount, 185);
  assert.equal(d.merchant, 'Uber Eats');

  // Delegates full bank SMS strings
  const e = parseQuickExpense('FNB :-) R85.00 paid from Cheq a/c..1234 @ KFC. Avail R1,000.00', { now });
  assert.equal(e.is_debit, true);
  assert.equal(e.amount, 85);
  assert.equal(e.merchant, 'KFC');
  assert.equal(e.bank, 'FNB');
});

test('parseBatchText parses multiple pasted messages and skips non-debits', () => {
  const batch = `FNB :-) R120.00 paid from Cheq a/c..4821 @ Spar. Avail R2,000.00

Your FNB OTP is 998877. Never share this PIN.

Capitec: Purchase of R85.50 at KFC Braamfontein from Main Account.`;
  const res = parseBatchText(batch, { now });
  assert.equal(res.transactions.length, 2);
  assert.equal(res.skipped, 1);
  assert.equal(res.transactions[0].merchant, 'SPAR');
  assert.equal(res.transactions[1].merchant, 'KFC Braamfontein');
});

test('statement parser parses SAMPLE_SA_STATEMENT_CSV and skips salary credit', () => {
  const res = parseStatement(SAMPLE_SA_STATEMENT_CSV, { filename: 'stmt.csv', now });
  assert.equal(res.format, 'csv');
  assert.equal(res.bank, 'Standard Bank');
  assert.equal(res.transactions.length, 6);
  assert.equal(res.skipped, 1);
  assert.ok(res.transactions.every((t) => t.amount > 0 && t.source === 'statement'));
  assert.ok(res.transactions.some((t) => /Netflix/i.test(t.merchant) && t.amount === 199));
});

test('statement parser handles split Debit/Credit CSV (Capitec style)', () => {
  const csv = `Date,Description,Debit,Credit,Balance
2026-12-01,CHECKERS SIXTY60,450.25,,2000.00
2026-12-02,SALARY DEPOSIT,,25000.00,27000.00
2026-12-03,ENGEN ROSEBANK,620.00,,26380.00`;
  const res = parseStatement(csv, { filename: 'capitec.csv', now });
  assert.equal(res.bank, 'Capitec');
  assert.equal(res.transactions.length, 2);
  assert.equal(res.skipped, 1);
  assert.equal(res.transactions[0].amount, 450.25);
  assert.equal(res.transactions[1].amount, 620);
});

test('statement parser handles OFX/QFX files', () => {
  const ofx = `<OFX>
<BANKMSGSRSV1><STMTTRNRS><STMTRS>
<BANKACCTFROM><ACCTID>1234567890</ACCTID></BANKACCTFROM>
<BANKTRANLIST>
<STMTTRN>
<TRNTYPE>DEBIT</TRNTYPE>
<DTPOSTED>20261214103000</DTPOSTED>
<TRNAMT>-199.00</TRNAMT>
<NAME>NETFLIX.COM</NAME>
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT</TRNTYPE>
<DTPOSTED>20261215</DTPOSTED>
<TRNAMT>5000.00</TRNAMT>
<NAME>SALARY</NAME>
</STMTTRN>
</BANKTRANLIST>
</STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>`;
  const res = parseStatement(ofx, { filename: 'fnb.ofx', now });
  assert.equal(res.format, 'ofx');
  assert.equal(res.transactions.length, 1);
  assert.equal(res.skipped, 1);
  assert.equal(res.transactions[0].amount, 199);
  assert.equal(res.transactions[0].merchant, 'Netflix');
  assert.equal(res.transactions[0].account_label, 'FNB ··7890');
});

test('findDuplicate uses ±24h window for recurring and statement sources', () => {
  const base = { amount: 199, merchant: 'Netflix', occurred_at: '2026-12-10T02:00:00Z', source: 'recurring' };
  assert.ok(findDuplicate({ amount: 199, merchant: 'Netflix.com', occurred_at: '2026-12-10T20:00:00Z', source: 'sms' }, [base]));
  assert.ok(!findDuplicate({ amount: 199, merchant: 'Netflix.com', occurred_at: '2026-12-12T04:00:00Z', source: 'sms' }, [base]));

  const tap = { amount: 189.9, merchant: 'Uber Eats', occurred_at: '2026-12-05T19:15:00Z', source: 'wallet' };
  assert.ok(findDuplicate({ amount: 189.9, merchant: 'Uber Eats Johannesburg', occurred_at: '2026-12-05T12:00:00Z', source: 'statement' }, [tap]));
});

test('parseIntakeParams and handleIntakeParams support private #hash and legacy ?query links', () => {
  const hashPay = parseIntakeParams(`#pay=${encodeURIComponent('R 52,00 at Vida e Caffe')}`, '');
  assert.equal(hashPay.pay, 'R 52,00 at Vida e Caffe');

  const hashEmail = parseIntakeParams(`#email=${encodeURIComponent('Subject: Your Netflix invoice\nAmount paid: R199.00')}`, '');
  const rEmail = handleIntakeParams(hashEmail);
  assert.equal(rEmail.ok, true);
  assert.equal(rEmail.tx.source, 'email');
  assert.equal(rEmail.tx.amount, 199);

  const hashQuick = parseIntakeParams(`#quick=${encodeURIComponent('R77 Coffee cash')}`, '');
  const rQuick = handleIntakeParams(hashQuick);
  assert.equal(rQuick.ok, true);
  assert.equal(rQuick.tx.source, 'quick');
  assert.equal(rQuick.tx.account_label, 'Cash');

  const legacy = parseIntakeParams('', `?sms=${encodeURIComponent('Capitec: Purchase of R45.00 at KFC from Main Account.')}`);
  const rLegacy = handleIntakeParams(legacy);
  assert.equal(rLegacy.ok, true);
  assert.equal(rLegacy.tx.source, 'sms');
  assert.equal(rLegacy.tx.amount, 45);
});
