import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractPdfText, isPdfBytes, buildSimplePdf } from '../src/parser/pdfExtractor.js';
import { parseStatement, parseTextStatement, createSampleSaPdfBytes } from '../src/parser/statementParser.js';
import { parseIntakeParams, handleIntakeParams } from '../src/features/connect/intake.js';
import { addTransaction, eraseAll, getState } from '../src/data/store.js';

globalThis.localStorage ??= {
  _m: {},
  getItem(k) { return this._m[k] ?? null; },
  setItem(k, v) { this._m[k] = String(v); },
  removeItem(k) { delete this._m[k]; },
};

const now = new Date('2026-12-22T12:00:00Z');

async function deflate(bytes) {
  const cs = new CompressionStream('deflate');
  const writer = cs.writable.getWriter();
  const wp = writer.write(bytes).then(() => writer.close());
  const reader = cs.readable.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  await wp;
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

function buildRawPdf(objects) {
  const enc = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);
  const chunks = [];
  let off = 0;
  const pushStr = (s) => { const b = enc(s); chunks.push(b); off += b.length; };
  const pushBytes = (b) => { chunks.push(b); off += b.length; };

  pushStr('%PDF-1.5\n');
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(off);
    pushStr(`${obj.num} 0 obj\n${obj.dict}\n`);
    if (obj.stream) {
      pushStr('stream\n');
      pushBytes(obj.stream);
      pushStr('\nendstream\n');
    }
    pushStr('endobj\n');
  }
  const xref = off;
  pushStr(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i <= objects.length; i++) pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  pushStr(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(off);
  let p = 0;
  for (const c of chunks) { out.set(c, p); p += c.length; }
  return out;
}

test('extractPdfText extracts uncompressed PDF rows and groups by Y coordinate', async () => {
  const content = [
    'BT',
    '/F1 10 Tf',
    '1 0 0 1 36 750 Tm (03 Dec) Tj',
    '1 0 0 1 100 750 Tm (CHECKERS SIXTY60) Tj',
    '1 0 0 1 300 750 Tm (642.50-) Tj',
    '1 0 0 1 36 736 Tm (05 Dec) Tj',
    '1 0 0 1 100 736 Tm (UBER EATS) Tj',
    '1 0 0 1 300 736 Tm (189.90-) Tj',
    'ET',
  ].join('\n');
  const pdf = await buildRawPdf([
    { num: 1, dict: '<< /Type /Catalog /Pages 2 0 R >>' },
    { num: 2, dict: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>' },
    { num: 3, dict: '<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>' },
    { num: 4, dict: `<< /Length ${content.length} >>`, stream: Uint8Array.from(content, (c) => c.charCodeAt(0)) },
  ]);
  assert.equal(isPdfBytes(pdf), true);
  const res = await extractPdfText(pdf);
  assert.equal(res.ok, true);
  assert.equal(res.pageCount, 1);
  assert.match(res.text, /03 Dec.*CHECKERS SIXTY60.*642\.50-/);
  assert.match(res.text, /05 Dec.*UBER EATS.*189\.90-/);
});

test('createSampleSaPdfBytes (FlateDecode) extracts and parses 6 Standard Bank purchases end-to-end', async () => {
  const bytes = await createSampleSaPdfBytes();
  assert.equal(isPdfBytes(bytes), true);
  const extracted = await extractPdfText(bytes);
  assert.equal(extracted.ok, true);
  const parsed = parseStatement(extracted.text, { filename: 'sample.pdf', formatHint: 'pdf', now });
  assert.equal(parsed.format, 'pdf');
  assert.equal(parsed.bank, 'Standard Bank');
  assert.equal(parsed.transactions.length, 6);
  assert.ok(parsed.transactions.some((t) => /Checkers Sixty60/i.test(t.merchant) && t.amount === 642.5));
  assert.ok(parsed.transactions.some((t) => /Netflix/i.test(t.merchant) && t.amount === 199));
  assert.ok(!parsed.transactions.some((t) => /Salary/i.test(t.merchant)));
});

test('extractPdfText decodes CID subsetted font ToUnicode CMap (bfchar + bfrange)', async () => {
  // Map 0001 -> 'A', 0002 -> 'B', 0003..0005 -> '0'..'2', 0010 -> ' '
  const cmapStr = `
/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
2 beginbfchar
<0001> <0041>
<0010> <0020>
endbfchar
1 beginbfrange
<0003> <0006> <0030>
endbfrange
1 beginbfrange
<0020> <0021> [<0052> <0053>]
endbfrange
endcmap`;
  const contentStr = 'BT /F1 10 Tf 36 750 Td <002000100003000400050006001000010021000100100003000400050006> Tj ET';
  const cmapBytes = await deflate(Uint8Array.from(cmapStr, (c) => c.charCodeAt(0)));
  const contentBytes = await deflate(Uint8Array.from(contentStr, (c) => c.charCodeAt(0)));

  const pdf = buildRawPdf([
    { num: 1, dict: '<< /Type /Catalog /Pages 2 0 R >>' },
    { num: 2, dict: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>' },
    { num: 3, dict: '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /Contents 6 0 R >>' },
    { num: 4, dict: '<< /Type /Font /Subtype /Type0 /ToUnicode 5 0 R >>' },
    { num: 5, dict: `<< /Length ${cmapBytes.length} /Filter /FlateDecode >>`, stream: cmapBytes },
    { num: 6, dict: `<< /Length ${contentBytes.length} /Filter /FlateDecode >>`, stream: contentBytes },
  ]);
  const res = await extractPdfText(pdf);
  assert.equal(res.ok, true);
  assert.equal(res.text.trim(), 'R 0123 ASA 0123');
});

test('extractPdfText unpacks PDF 1.5+ /ObjStm compressed object streams', async () => {
  const obj3Body = '<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>';
  const header = `3 0 `;
  const stmRaw = Uint8Array.from(header + obj3Body, (c) => c.charCodeAt(0));
  const stmCompressed = await deflate(stmRaw);
  const content = 'BT /F1 10 Tf 36 750 Td (FNB Statement 100.00) Tj ET';
  const contentCompressed = await deflate(Uint8Array.from(content, (c) => c.charCodeAt(0)));

  const pdf = buildRawPdf([
    { num: 1, dict: '<< /Type /Catalog /Pages 2 0 R >>' },
    { num: 2, dict: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>' },
    { num: 3, dict: `<< /Type /ObjStm /N 1 /First ${header.length} /Length ${stmCompressed.length} /Filter /FlateDecode >>`, stream: stmCompressed },
  ]);
  // Replace num 3 in raw PDF cleanly: use object 5 for ObjStm so object 3 is ONLY inside ObjStm!
  const pdf2 = buildRawPdf([
    { num: 1, dict: '<< /Type /Catalog /Pages 2 0 R >>' },
    { num: 2, dict: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>' },
    { num: 4, dict: `<< /Length ${contentCompressed.length} /Filter /FlateDecode >>`, stream: contentCompressed },
    { num: 5, dict: `<< /Type /ObjStm /N 1 /First ${header.length} /Length ${stmCompressed.length} /Filter /FlateDecode >>`, stream: stmCompressed },
  ]);
  assert.ok(pdf.length > 0);
  const res = await extractPdfText(pdf2);
  assert.equal(res.ok, true);
  assert.match(res.text, /FNB Statement 100\.00/);
});

test('extractPdfText reports encrypted and scanned (no-text) PDFs cleanly', async () => {
  const encPdf = buildRawPdf([
    { num: 1, dict: '<< /Type /Catalog /Pages 2 0 R /Encrypt 3 0 R >>' },
    { num: 2, dict: '<< /Type /Pages /Kids [] /Count 0 >>' },
    { num: 3, dict: '<< /Filter /Standard /V 2 /R 3 >>' },
  ]);
  const encRes = await extractPdfText(encPdf);
  assert.equal(encRes.ok, false);
  assert.equal(encRes.reason, 'encrypted');

  const emptyPdf = await buildSimplePdf([[]], { compress: true });
  const emptyRes = await extractPdfText(emptyPdf);
  assert.equal(emptyRes.ok, false);
  assert.equal(emptyRes.reason, 'no-text');
});

test('parseTextStatement handles FNB balance-delta debit vs Cr credit resolution', () => {
  const text = `First National Bank
Statement Period: 01 Dec 2026 - 20 Dec 2026
Account 4821
01 Dec  Opening Balance  10,000.00Cr
03 Dec  POS Purchase Checkers Sixty60  650.00  9,350.00Cr
05 Dec  EFT Credit Client Payment  2,000.00Cr  11,350.00Cr
07 Dec  Uber Eats  189.90  11,160.10Cr
10 Dec  Bonus Payout  500.00  11,660.10Cr`;
  const res = parseTextStatement(text, { now });
  assert.equal(res.bank, 'FNB');
  assert.equal(res.transactions.length, 2);
  assert.equal(res.transactions[0].amount, 650);
  assert.equal(res.transactions[1].amount, 189.9);
  assert.equal(new Date(res.transactions[0].occurred_at).getFullYear(), 2026);
});

test('parseTextStatement handles Capitec space-thousands comma-decimal format', () => {
  const text = `Capitec Bank Statement
Account: Main Account 9012
01/12/2026  Opening Balance  5 000,00
03/12/2026  Checkers Sixty60 Rosebank  -1 249,50  3 750,50
05/12/2026  Salary Acme Corp  25 000,00  28 750,50
06/12/2026  Engen Fourways  -620,00  28 130,50`;
  const res = parseTextStatement(text, { now });
  assert.equal(res.bank, 'Capitec');
  assert.equal(res.transactions.length, 2);
  assert.equal(res.transactions[0].amount, 1249.5);
  assert.equal(res.transactions[1].amount, 620);
});

test('parseTextStatement handles Nedbank/Absa DR/CR markers and wrapped descriptions', () => {
  const text = `Nedbank Statement
2026-12-03  POS PURCHASE SPAR
ROSEBANK JOHANNESBURG  450.00 DR  12 000.00 CR
2026-12-04  DEPOSIT FROM SAVINGS  1 000.00 CR  13 000.00 CR
2026-12-05  DIS-CHEM
SANDTON CITY  214.30 DR  12 785.70 CR`;
  const res = parseTextStatement(text, { now });
  assert.equal(res.bank, 'Nedbank');
  assert.equal(res.transactions.length, 2);
  assert.equal(res.transactions[0].amount, 450);
  assert.match(res.transactions[0].merchant, /SPAR/i);
  assert.equal(res.transactions[1].amount, 214.3);
  assert.match(res.transactions[1].merchant, /Dis-Chem/i);
});

test('parseStatement falls back to text parser when pasted PDF text has no CSV header', () => {
  const pasted = `Standard Bank
03 Dec  UBER EATS  189.90-  10,000.00`;
  const res = parseStatement(pasted, { now });
  assert.equal(res.transactions.length, 1);
  assert.equal(res.transactions[0].amount, 189.9);
});

test('#statement= private hash intake imports PDF text and deduplicates against Apple Pay', () => {
  eraseAll();
  addTransaction({
    amount: 189.9,
    merchant: 'Uber Eats',
    source: 'wallet',
    occurred_at: '2026-12-05T19:00:00.000Z',
  });
  const stmtText = `Standard Bank Statement
Statement Period: 01 Dec 2026 - 20 Dec 2026
05 Dec  UBER EATS JOHANNESBURG  189.90-  14,000.00
10 Dec  NETFLIX.COM  199.00-  13,801.00`;
  const params = parseIntakeParams(`#statement=${encodeURIComponent(stmtText)}`, '');
  const r = handleIntakeParams(params);
  assert.equal(r.ok, true);
  assert.equal(r.count, 1);
  assert.match(r.message, /merged 1 duplicate/i);
  assert.equal(getState().transactions.length, 2);
});
