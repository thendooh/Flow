// 100% on-device CSV, TSV, and OFX/QFX bank statement parser for South African banks.
// Supports Standard Bank, FNB, Capitec, Absa, Nedbank, TymeBank, Discovery Bank, and Investec.
// Pure functions, zero dependencies: runs in Safari and under `node --test`.

import { BANKS, normalizeMerchant } from './transactionParser.js';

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

function parseCsv(content, { filename = '', now = new Date() } = {}) {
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

/**
 * Parse a CSV, TSV, or OFX/QFX bank statement on-device.
 * Only debit (spending) rows are returned; credits, salaries, and balance lines are skipped.
 */
export function parseStatement(content, opts = {}) {
  const text = String(content || '').trim();
  if (!text) return { format: 'csv', bank: '', transactions: [], skipped: 0 };
  if (/<OFX>|<STMTTRN>/i.test(text)) return parseOfx(text, opts);
  return parseCsv(text, opts);
}
