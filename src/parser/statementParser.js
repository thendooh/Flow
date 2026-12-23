// 100% on-device PDF, CSV, TSV, and OFX/QFX bank statement parser for South African banks.
// Supports Standard Bank, FNB, Capitec, Absa, Nedbank, TymeBank, Discovery Bank, and Investec.
// Pure functions, zero dependencies: runs in Safari and under `node --test`.

import { BANKS, normalizeMerchant } from './transactionParser.js';
import { buildSimplePdf } from './pdfExtractor.js';

export const SAMPLE_SA_STATEMENT_CSV = `Standard Bank Statement
Account,Cheque ··4821
Period,01 Dec 2026 - 21 Dec 2026
Date,Description,Amount,Balance
2026-12-03,POS PURCHASE CHECKERS SIXTY60 ROSEBANK,-642.50,14250.00
2026-12-05,UBER EATS JOHANNESBURG ZA,-189.90,14060.10
2026-12-08,SALARY ACME PAYROLL,28500.00,42560.10
2026-12-10,DEBIT ORDER NETFLIX.COM,-199.00,42361.10
2026-12-12,SPOTIFY P123456,-64.99,42296.11
2026-12-18,CARD PURCHASE WOOLWORTHS FOOD SANDTON,-384.20,41911.91
2026-12-20,ENGEN FOURWAYS 4821,-520.00,41391.91`;

export const SAMPLE_SA_PDF_LINES = [
  'Standard Bank of South Africa',
  'Statement Period: 01 Dec 2026 - 21 Dec 2026',
  'Account: Cheque Account 4821',
  'Date  Description  Amount  Balance',
  '01 Dec  OPENING BALANCE  14,892.50',
  '03 Dec  POS PURCHASE CHECKERS SIXTY60 ROSEBANK  642.50-  14,250.00',
  '05 Dec  UBER EATS JOHANNESBURG ZA  189.90-  14,060.10',
  '08 Dec  SALARY ACME PAYROLL  28,500.00  42,560.10',
  '10 Dec  DEBIT ORDER NETFLIX.COM  199.00-  42,361.10',
  '12 Dec  SPOTIFY P123456  64.99-  42,296.11',
  '18 Dec  CARD PURCHASE WOOLWORTHS FOOD SANDTON  384.20-  41,911.91',
  '20 Dec  ENGEN FOURWAYS 4821  520.00-  41,391.91',
  '21 Dec  CLOSING BALANCE  41,391.91',
];

/** Build a real Flate-compressed sample South African PDF bank statement on-device. */
export async function createSampleSaPdfBytes() {
  return buildSimplePdf([SAMPLE_SA_PDF_LINES], { compress: true });
}

function detectBankFromMeta(text) {
  const b = BANKS.find((x) => x.id !== 'applepay' && x.re.test(text));
  return b ? b.label : '';
}

function parseSignedAmount(raw) {
  if (raw === null || raw === undefined) return null;
  let s = String(raw).trim();
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (/-\s*$/.test(s) || /^\s*-/.test(s) || /\bDR\b/i.test(s)) negative = true;
  if (/\bCR\b/i.test(s)) negative = false;
  s = s.replace(/zar|r(?=\s?-?\d)|dr|cr|\s|\u00a0|-/gi, '').replace(/[^\d.,]/g, '');
  if (!s) return null;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (lastComma > -1) {
    const decimals = s.length - lastComma - 1;
    s = decimals === 2 && s.split(',').length === 2 ? s.replace(',', '.') : s.replace(/,/g, '');
  }
  const n = parseFloat(s);
  if (!Number.isFinite(n) || n === 0) return null;
  const val = Math.round(Math.abs(n) * 100) / 100;
  return negative ? -val : val;
}

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

function parseStatementDate(raw, now = new Date()) {
  const s = String(raw || '').trim();
  if (!s) return now.toISOString();
  // YYYYMMDD or YYYYMMDDHHMMSS (OFX / Standard Bank numeric)
  const compact = /^(\d{4})(\d{2})(\d{2})(?:(\d{2})(\d{2})(\d{2})?)?/.exec(s);
  if (compact) {
    const d = new Date(
      parseInt(compact[1], 10),
      parseInt(compact[2], 10) - 1,
      parseInt(compact[3], 10),
      compact[4] ? parseInt(compact[4], 10) : 12,
      compact[5] ? parseInt(compact[5], 10) : 0,
      compact[6] ? parseInt(compact[6], 10) : 0
    );
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  // YYYY-MM-DD or YYYY/MM/DD
  const iso = /^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/.exec(s);
  if (iso) {
    const d = new Date(parseInt(iso[1], 10), parseInt(iso[2], 10) - 1, parseInt(iso[3], 10), 12, 0, 0);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  // DD/MM/YYYY or DD-MM-YY
  const dmy = /^(\d{1,2})[-\/](\d{1,2})[-\/](\d{2,4})/.exec(s);
  if (dmy) {
    const yr = dmy[3].length === 2 ? 2000 + parseInt(dmy[3], 10) : parseInt(dmy[3], 10);
    const d = new Date(yr, parseInt(dmy[2], 10) - 1, parseInt(dmy[1], 10), 12, 0, 0);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  // DD MMM YYYY
  const dmon = /(\d{1,2})\s?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,]*(\d{2,4})?/i.exec(s);
  if (dmon) {
    const yr = dmon[3] ? (dmon[3].length === 2 ? 2000 + parseInt(dmon[3], 10) : parseInt(dmon[3], 10)) : now.getFullYear();
    const d = new Date(yr, MONTHS[dmon[2].toLowerCase()], parseInt(dmon[1], 10), 12, 0, 0);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  const fallback = new Date(s);
  return Number.isNaN(fallback.getTime()) ? now.toISOString() : fallback.toISOString();
}

function cleanStatementMerchant(raw) {
  let s = String(raw || '')
    .replace(/\b(?:pos\s*purchase|card\s*purchase|debit\s*card(?:\s*purchase)?|credit\s*card|debit\s*order|eft\s*(?:payment|debit)|purchase|visa|mastercard|intl\s*purchase|contactless|tap\s*to\s*pay)\b/gi, ' ')
    .replace(/\b(?:p|ref|auth|txn|trx|card)[-_:]?\d{4,}\b/gi, ' ')
    .replace(/\*+\d+|\.{2,}\d+/g, ' ')
    .replace(/\b\d{4,}\b/g, ' ')
    .replace(/\b(?:za|rsa|jhb|cpt|dbn|pta)\b/gi, ' ')
    .replace(/\.com\b/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-:,./]+|[\s\-:,./]+$/g, '')
    .trim();
  return normalizeMerchant(s) || 'Unknown merchant';
}

function splitDelimitedLine(line, sep) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === sep && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function detectDelimiter(lines) {
  const sample = lines.slice(0, 15).join('\n');
  const counts = [
    [',', (sample.match(/,/g) || []).length],
    [';', (sample.match(/;/g) || []).length],
    ['\t', (sample.match(/\t/g) || []).length],
  ].sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ',';
}

function parseOfx(content, { filename = '', now = new Date() } = {}) {
  const bankMatch = /<ORG>([^<\r\n]+)/i.exec(content);
  const bank = detectBankFromMeta(`${bankMatch ? bankMatch[1] : ''} ${filename}`) || (bankMatch ? bankMatch[1].trim() : '');
  const acctMatch = /<ACCTID>([^<\r\n]+)/i.exec(content);
  const acctHint = acctMatch ? acctMatch[1].trim().slice(-4) : '';
  const accountLabel = [bank, acctHint && `··${acctHint}`].filter(Boolean).join(' ') || 'Statement';

  const blocks = content.split(/<STMTTRN>/i).slice(1);
  const transactions = [];
  let skipped = 0;

  for (const rawBlock of blocks) {
    const block = rawBlock.split(/<\/STMTTRN>/i)[0];
    const tag = (name) => {
      const m = new RegExp(`<${name}>([^<\\r\\n]+)`, 'i').exec(block);
      return m ? m[1].trim() : '';
    };
    const amt = parseSignedAmount(tag('TRNAMT'));
    const trnType = tag('TRNTYPE').toUpperCase();
    // Only spending (negative amounts or explicit DEBIT with positive number)
    if (amt === null || amt > 0 || trnType === 'CREDIT' || trnType === 'DEP') {
      skipped++;
      continue;
    }
    const rawDesc = [tag('NAME'), tag('MEMO')].filter(Boolean).join(' ').trim();
    if (/opening balance|closing balance|balance brought forward/i.test(rawDesc)) {
      skipped++;
      continue;
    }
    transactions.push({
      amount: Math.abs(amt),
      merchant: cleanStatementMerchant(rawDesc),
      occurred_at: parseStatementDate(tag('DTPOSTED'), now),
      source: 'statement',
      account_label: accountLabel,
      raw_text: `${tag('DTPOSTED')} · ${rawDesc} · ${tag('TRNAMT')}`,
    });
  }
  return { format: 'ofx', bank: bank || 'Bank statement', transactions, skipped };
}

function findHeaderRow(lines, sep) {
  const limit = Math.min(lines.length, 15);
  for (let i = 0; i < limit; i++) {
    const cols = splitDelimitedLine(lines[i], sep).map((c) => c.toLowerCase());
    if (cols.length < 3) continue;
    const hasDate = cols.some((c) => /\bdate\b/.test(c));
    const hasDesc = cols.some((c) => /desc|narrat|detail|merchant|particular|reference/.test(c));
    const hasAmt = cols.some((c) => /amount|value|debit|money\s*out|withdraw|credit|money\s*in/.test(c));
    if (hasDate && (hasDesc || hasAmt) && hasAmt) return { index: i, cols };
  }
  return null;
}

const ALLOWED_SOURCES = new Set(['sms', 'wallet', 'email', 'ocr', 'quick', 'statement', 'share', 'manual', 'recurring']);

/** Quote-aware RFC-4180 CSV record splitter (handles commas and newlines inside quoted cells). */
function splitCsvRecords(content, sep = ',') {
  const text = String(content || '').replace(/^\uFEFF/, '');
  const records = [];
  let row = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === sep && !inQuotes) {
      row.push(cur);
      cur = '';
    } else if ((ch === '\r' || ch === '\n') && !inQuotes) {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cur);
      cur = '';
      if (row.some((c) => c.trim() !== '')) records.push(row);
      row = [];
    } else {
      cur += ch;
    }
  }
  row.push(cur);
  if (row.some((c) => c.trim() !== '')) records.push(row);
  return records;
}

/**
 * Parse a CSV exported from FlowBudget itself (Settings -> Export CSV).
 * Preserves exact IDs, positive amounts, ISO timestamps, categories, notes, and sources
 * so entries can be merged cleanly between Safari, Home Screen, and Chrome.
 */
function parseFlowBudgetCsv(content, { now = new Date() } = {}) {
  const firstLine = String(content || '').replace(/^\uFEFF/, '').split(/\r?\n/)[0] || '';
  if (!firstLine) return null;
  const sep = detectDelimiter([firstLine]);
  const records = splitCsvRecords(content, sep);
  if (!records.length) return null;

  const cols = records[0].map((c) => c.trim().toLowerCase());
  const merchantCol = cols.indexOf('merchant');
  const amountCol = cols.indexOf('amount');
  const occurredCol = cols.indexOf('occurred_at');
  const catCol = cols.indexOf('category');
  const srcCol = cols.indexOf('source');
  const isFlowBudget = merchantCol > -1 && amountCol > -1 && (occurredCol > -1 || (catCol > -1 && srcCol > -1));
  if (!isFlowBudget) return null;

  const idCol = cols.indexOf('id');
  const curCol = cols.indexOf('currency');
  const acctCol = cols.indexOf('account_label');
  const noteCol = cols.indexOf('note');

  const transactions = [];
  let skipped = 0;

  for (let i = 1; i < records.length; i++) {
    const r = records[i];
    const amtRaw = parseSignedAmount(r[amountCol]);
    if (amtRaw === null || amtRaw === 0) {
      skipped++;
      continue;
    }
    const rawDate = occurredCol > -1 ? (r[occurredCol] || '').trim() : '';
    const d = rawDate ? new Date(rawDate) : null;
    const occurred_at = d && !Number.isNaN(d.getTime()) ? d.toISOString() : parseStatementDate(rawDate, now);
    const rawSource = srcCol > -1 ? (r[srcCol] || '').trim().toLowerCase() : 'manual';
    const category = catCol > -1 ? (r[catCol] || '').trim() || null : null;
    const id = idCol > -1 ? (r[idCol] || '').trim() || undefined : undefined;
    const merchant = (r[merchantCol] || '').trim() || 'Unknown merchant';
    const tx = {
      id,
      amount: Math.round(Math.abs(amtRaw) * 100) / 100,
      currency: curCol > -1 ? (r[curCol] || '').trim() || 'ZAR' : 'ZAR',
      merchant,
      occurred_at,
      source: ALLOWED_SOURCES.has(rawSource) ? rawSource : 'manual',
      account_label: acctCol > -1 ? (r[acctCol] || '').trim() : '',
      category,
      note: noteCol > -1 ? (r[noteCol] || '').trim() : '',
      raw_text: '',
    };
    transactions.push(tx);
  }

  return { format: 'flowbudget-csv', bank: 'FlowBudget export', transactions, skipped };
}

function parseCsv(content, { filename = '', now = new Date() } = {}) {
  const fb = parseFlowBudgetCsv(content, { now });
  if (fb) return fb;

  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return { format: 'csv', bank: '', transactions: [], skipped: 0 };

  const sep = detectDelimiter(lines);
  const header = findHeaderRow(lines, sep);
  const preamble = header ? lines.slice(0, header.index).join(' ') : '';
  const bank = detectBankFromMeta(`${preamble} ${filename}`);
  const acctMatch = /(?:acc(?:ount)?|cheque|card)[^\d]{0,12}(\d{4,6})/i.exec(preamble);
  const accountLabel = [bank, acctMatch && `··${acctMatch[1].slice(-4)}`].filter(Boolean).join(' ') || 'Statement';

  if (!header) {
    return { format: 'csv', bank: bank || 'Bank statement', transactions: [], skipped: lines.length };
  }

  const { index: headerIdx, cols } = header;
  const dateCol = cols.findIndex((c) => /transaction\s*date|posting\s*date|\bdate\b/.test(c));
  const descCols = cols
    .map((c, idx) => ({ c, idx }))
    .filter(({ c }) => /desc|narrat|detail|merchant|particular/.test(c))
    .map(({ idx }) => idx);
  const amountCol = cols.findIndex((c) => /\bamount\b|\bvalue\b/.test(c) && !/balance/.test(c));
  const debitCol = cols.findIndex((c) => /debit|money\s*out|withdraw|\bout\b/.test(c));
  const creditCol = cols.findIndex((c) => /credit|money\s*in|deposit|\bin\b/.test(c));

  const transactions = [];
  let skipped = 0;

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const row = splitDelimitedLine(lines[i], sep);
    if (row.length < 2) {
      skipped++;
      continue;
    }
    const rawDesc = descCols.length
      ? descCols.map((idx) => row[idx] || '').filter(Boolean).join(' ').trim()
      : row.filter((_, idx) => idx !== dateCol && idx !== amountCol && idx !== debitCol && idx !== creditCol)[0] || '';
    if (!rawDesc || /^(?:opening|closing)\s*balance|balance\s*(?:brought|carried)\s*forward/i.test(rawDesc)) {
      skipped++;
      continue;
    }

    let spend = null;
    if (debitCol > -1) {
      const dVal = parseSignedAmount(row[debitCol]);
      const cVal = creditCol > -1 ? parseSignedAmount(row[creditCol]) : null;
      if (dVal !== null) spend = Math.abs(dVal);
      else if (cVal !== null) {
        skipped++;
        continue;
      }
    } else if (amountCol > -1) {
      const val = parseSignedAmount(row[amountCol]);
      // In signed-amount bank statements, negative values are spending; positive values are credits/income.
      if (val === null || val > 0) {
        skipped++;
        continue;
      }
      spend = Math.abs(val);
    }

    if (!spend || spend <= 0) {
      skipped++;
      continue;
    }

    transactions.push({
      amount: Math.round(spend * 100) / 100,
      merchant: cleanStatementMerchant(rawDesc),
      occurred_at: parseStatementDate(dateCol > -1 ? row[dateCol] : '', now),
      source: 'statement',
      account_label: accountLabel,
      raw_text: lines[i],
    });
  }

  return { format: 'csv', bank: bank || 'Bank statement', transactions, skipped };
}

// ---------- Free-text / PDF bank statement parser (SA banks) ----------

const SKIP_TEXT_LINE_RE = /^(?:page\s+\d+(?:\s+of\s+\d+)?|date\s+description|statement\s+(?:period|date|number|summary)|account\s+(?:number|type|holder|summary)|opening\s+balance|closing\s+balance|balance\s+(?:brought|carried)\s+forward|brought\s+forward|carried\s+forward|total\s+(?:debits?|credits?|fees?|deposits?|withdrawals?|money\s+(?:in|out))|vat\s+summary|branch\s+code|customer\s+care|registered\s+credit\s+provider|fsp\s+\d|disclaimer|end\s+of\s+statement)/i;
const CREDIT_DESC_RE = /\b(?:salary|deposit|payment\s+received|received\s+from|credit\s+interest|interest\s+received|refund(?:ed)?|reversal|reversed|inward|transfer\s+(?:in|from\s+savings)|cash\s+deposit|payroll)\b/i;

// Leading date token: YYYY-MM-DD | DD/MM/YYYY | DD/MM/YY | DD/MM | DD MMM YYYY | DD MMM | MMM DD
const LEADING_DATE_RE = /^(?:(\d{4}[-\/]\d{1,2}[-\/]\d{1,2})|(\d{1,2}[-\/]\d{1,2}(?:[-\/]\d{2,4})?)|(\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:[\s,]+\d{2,4})?)|((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:[\s,]+\d{2,4})?))(?=\s|$)/i;

// Monetary value WITH 2 decimal places (so card digits/years/Sixty60 are never treated as amounts).
const TEXT_AMOUNT_RE = /(?:^|\s)([+-]?\(?(?:ZAR|R)?\s?(?:\d{1,3}(?:[ ,]\d{3})+|\d+)[.,]\d{2}\)?(?:\s*(?:CR|DR)|-)?)(?=\s|$)/gi;

function inferStatementYear(text, now = new Date()) {
  const periodMatch = /(?:period|from|statement\s+date)[^\n]{0,40}\b(20\d{2})\b/i.exec(text);
  if (periodMatch) return parseInt(periodMatch[1], 10);
  const fullDate = /\b(20\d{2})[-\/]\d{1,2}[-\/]\d{1,2}\b|\b\d{1,2}[-\/]\d{1,2}[-\/](20\d{2})\b|\b\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,]+(20\d{2})\b/i.exec(text);
  if (fullDate) return parseInt(fullDate[1] || fullDate[2] || fullDate[3], 10);
  return now.getFullYear();
}

function parseTextDate(token, statementYear, now = new Date()) {
  const s = String(token || '').trim();
  // Explicit 4-digit or 2-digit year
  if (/^\d{4}[-\/]\d{1,2}[-\/]\d{1,2}$/.test(s) || /^\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4}$/.test(s)) {
    return parseStatementDate(s, now);
  }
  const hasYear = /\b\d{2,4}\b$/.test(s) && !/^\d{1,2}$/.test(s.trim().split(/[\s\/-]+/).pop());
  if (hasYear && /[a-z]/i.test(s)) return parseStatementDate(s, now);

  // DD/MM (no year)
  const dm = /^(\d{1,2})[-\/](\d{1,2})$/.exec(s);
  if (dm) {
    const d = new Date(statementYear, parseInt(dm[2], 10) - 1, parseInt(dm[1], 10), 12, 0, 0);
    if (!Number.isNaN(d.getTime())) {
      if (d.getTime() - now.getTime() > 45 * 86400000) d.setFullYear(d.getFullYear() - 1);
      return d.toISOString();
    }
  }
  // DD MMM (no year)
  const dmon = /^(\d{1,2})\s+([a-z]{3})[a-z]*$/i.exec(s);
  if (dmon && MONTHS[dmon[2].toLowerCase()] !== undefined) {
    const d = new Date(statementYear, MONTHS[dmon[2].toLowerCase()], parseInt(dmon[1], 10), 12, 0, 0);
    if (!Number.isNaN(d.getTime())) {
      if (d.getTime() - now.getTime() > 45 * 86400000) d.setFullYear(d.getFullYear() - 1);
      return d.toISOString();
    }
  }
  // MMM DD (no year)
  const mday = /^([a-z]{3})[a-z]*\s+(\d{1,2})$/i.exec(s);
  if (mday && MONTHS[mday[1].toLowerCase()] !== undefined) {
    const d = new Date(statementYear, MONTHS[mday[1].toLowerCase()], parseInt(mday[2], 10), 12, 0, 0);
    if (!Number.isNaN(d.getTime())) {
      if (d.getTime() - now.getTime() > 45 * 86400000) d.setFullYear(d.getFullYear() - 1);
      return d.toISOString();
    }
  }
  return parseStatementDate(s, now);
}

function extractTextAmounts(line) {
  const out = [];
  TEXT_AMOUNT_RE.lastIndex = 0;
  let m;
  while ((m = TEXT_AMOUNT_RE.exec(line))) {
    const raw = m[1].trim();
    const isDebitExplicit = /^\s*-|-\s*$|^\(.*\)$|\bDR\b/i.test(raw);
    const isCreditExplicit = /^\s*\+|\bCR\b/i.test(raw);
    const val = parseSignedAmount(raw);
    if (val === null) continue;
    const matchStart = m.index + (m[0].length - m[1].length);
    out.push({
      raw,
      value: Math.abs(val),
      signed: isDebitExplicit ? -Math.abs(val) : isCreditExplicit ? Math.abs(val) : null,
      isDebitExplicit,
      isCreditExplicit,
      start: matchStart,
      end: matchStart + raw.length,
    });
  }
  return out;
}

/**
 * Parse extracted text from a South African PDF bank statement (or copied PDF text).
 * Resolves debit vs credit using explicit signs/DR/CR tags, running-balance deltas, and credit keywords.
 */
export function parseTextStatement(content, { filename = '', now = new Date(), formatHint = 'pdf' } = {}) {
  const rawText = String(content || '').replace(/\u00a0/g, ' ');
  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return { format: formatHint, bank: '', transactions: [], skipped: 0 };

  const headerSample = lines.slice(0, 20).join('\n');
  const bank = detectBankFromMeta(`${headerSample} ${filename}`);
  const acctMatch = /(?:acc(?:ount)?|cheque|card|acc\s*no)[^\d]{0,16}(\d{4,6})/i.exec(headerSample);
  const accountLabel = [bank, acctMatch && `··${acctMatch[1].slice(-4)}`].filter(Boolean).join(' ') || 'Statement';
  const statementYear = inferStatementYear(headerSample, now);

  // Merge wrapped continuation lines onto the preceding date-anchored entry
  let prevBalance = null;
  const entries = [];
  let current = null;
  let skipped = 0;

  for (const line of lines) {
    // Seed opening balance before skipping header/balance rows
    if (/opening\s+balance|balance\s+brought\s+forward|brought\s+forward/i.test(line)) {
      const amts = extractTextAmounts(line);
      if (amts.length) {
        const last = amts[amts.length - 1];
        prevBalance = last.isDebitExplicit ? -last.value : last.value;
      }
      skipped++;
      current = null;
      continue;
    }

    if (SKIP_TEXT_LINE_RE.test(line)) {
      if (/closing\s+balance/i.test(line)) current = null;
      skipped++;
      continue;
    }

    const dm = LEADING_DATE_RE.exec(line);
    if (dm) {
      if (current) entries.push(current);
      const dateStr = dm[1] || dm[2] || dm[3] || dm[4];
      const rest = line.slice(dm[0].length).trim();
      current = { dateStr, raw: rest, fullLine: line };
    } else if (current) {
      // Continuation line (wrapped merchant name or amounts on next row)
      current.raw += ' ' + line;
      current.fullLine += ' ' + line;
    }
  }
  if (current) entries.push(current);

  const transactions = [];

  for (const entry of entries) {
    // Strip leading secondary posting date if bank printed two dates side by side
    let body = entry.raw.replace(LEADING_DATE_RE, '').trim();
    if (/^(?:opening|closing)\s+balance|balance\s+(?:brought|carried)\s+forward/i.test(body)) {
      const amts = extractTextAmounts(body);
      if (amts.length) {
        const last = amts[amts.length - 1];
        prevBalance = last.isDebitExplicit ? -last.value : last.value;
      }
      skipped++;
      continue;
    }

    const amts = extractTextAmounts(body);
    if (!amts.length) {
      skipped++;
      continue;
    }

    // Heuristic: if >= 2 monetary values, last is running balance and second-to-last is transaction amount.
    let txAmt = amts[0];
    let currBalance = null;
    if (amts.length >= 2) {
      const balObj = amts[amts.length - 1];
      txAmt = amts[amts.length - 2];
      currBalance = balObj.isDebitExplicit ? -balObj.value : balObj.value;
    }

    const descPart = body.slice(0, txAmt.start).trim();
    if (!descPart) {
      if (currBalance !== null) prevBalance = currBalance;
      skipped++;
      continue;
    }

    // 3-tier debit vs credit decision
    let isDebit = null;
    if (txAmt.isDebitExplicit) isDebit = true;
    else if (txAmt.isCreditExplicit) isDebit = false;
    else if (prevBalance !== null && currBalance !== null) {
      if (Math.abs((prevBalance - txAmt.value) - currBalance) <= 0.05) isDebit = true;
      else if (Math.abs((prevBalance + txAmt.value) - currBalance) <= 0.05) isDebit = false;
    }
    if (isDebit === null) {
      isDebit = !CREDIT_DESC_RE.test(descPart);
    }

    // Always advance prevBalance so subsequent rows stay accurate
    if (currBalance !== null) prevBalance = currBalance;

    if (!isDebit || txAmt.value <= 0) {
      skipped++;
      continue;
    }

    transactions.push({
      amount: Math.round(txAmt.value * 100) / 100,
      merchant: cleanStatementMerchant(descPart),
      occurred_at: parseTextDate(entry.dateStr, statementYear, now),
      source: 'statement',
      account_label: accountLabel,
      raw_text: entry.fullLine,
    });
  }

  return { format: formatHint, bank: bank || 'Bank statement', transactions, skipped };
}

/**
 * Parse a PDF-extracted text, CSV, TSV, or OFX/QFX bank statement on-device.
 * Only debit (spending) rows are returned; credits, salaries, and balance lines are skipped.
 */
export function parseStatement(content, opts = {}) {
  const text = String(content || '').trim();
  if (!text) return { format: opts.formatHint || 'csv', bank: '', transactions: [], skipped: 0 };
  if (/<OFX>|<STMTTRN>/i.test(text)) return parseOfx(text, opts);
  if (opts.formatHint === 'pdf') return parseTextStatement(text, opts);
  const csvRes = parseCsv(text, opts);
  if (csvRes.transactions.length > 0) return csvRes;
  const textRes = parseTextStatement(text, { ...opts, formatHint: 'text' });
  return textRes.transactions.length > 0 ? textRes : csvRes;
}
