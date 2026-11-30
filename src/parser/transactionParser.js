// South African bank SMS + Apple Wallet parser.
// Pure functions, no DOM: also runs under `node --test`.

export const BANKS = [
  { id: 'fnb', label: 'FNB', re: /\bfnb\b|first national/i },
  { id: 'capitec', label: 'Capitec', re: /capitec/i },
  { id: 'standard', label: 'Standard Bank', re: /standard\s*bank|\bsbsa\b/i },
  { id: 'absa', label: 'Absa', re: /\babsa\b/i },
  { id: 'nedbank', label: 'Nedbank', re: /nedbank/i },
  { id: 'tyme', label: 'TymeBank', re: /tyme\s*bank|\btyme\b/i },
  { id: 'discovery', label: 'Discovery Bank', re: /discovery/i },
  { id: 'applepay', label: 'Apple Pay', re: /apple\s*pay|apple\s*wallet/i },
];

const OTP_RE = /\b(otp|one[\s-]?time[\s-]?(pin|password)|verification code|security code|do not share|never share|auth(entication)? code)\b/i;
const CREDIT_RE = /\b(paid into|credited|credit(ed)? to|received|deposit(ed)?|incoming|refund(ed)?|reversal|reversed|inward|salary|transfer(red)? (in|into)|has been paid to your)\b/i;
const MARKETING_RE = /\b(win|winner|offer|promo(tion)?|apply now|click|t&cs?|terms apply|reply stop|opt[\s-]?out|congratulations|you qualify|pre-?approved|limited time|visit www|download the app)\b/i;
const DEBIT_RE = /\b(purchase|purch|pur|spent|spend|paid|payment|reserved|withdrawal|withdrawn|debit(ed)?|deducted|bought|tap(ped)?|card transaction|pos|apple pay|cash ?send|eft|debit order)\b/i;
const BALANCE_ONLY_RE = /\b(balance|bal|avail(able)?)\b/i;

// R1,249.50 | R 85.00 | ZAR 1 249,50 | R-450.00 | R85
const AMOUNT_RE = /(?<![A-Za-z])(?:ZAR|R)\s?-?\s?(\d{1,3}(?:[ ,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?!\d)/gi;

/** Parse "1,249.50", "1 249,50", "R85", "85.00" into a positive number. */
export function parseAmount(input) {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') return Number.isFinite(input) ? Math.abs(input) : null;
  let s = String(input).replace(/zar|r(?=\s?-?\d)|\s| |-/gi, '').replace(/[^\d.,]/g, '');
  if (!s) return null;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    // the later separator is the decimal one
    if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (lastComma > -1) {
    const decimals = s.length - lastComma - 1;
    s = decimals === 2 && s.split(',').length === 2 ? s.replace(',', '.') : s.replace(/,/g, '');
  }
  const n = parseFloat(s);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

function findAmounts(text) {
  const out = [];
  AMOUNT_RE.lastIndex = 0;
  let m;
  while ((m = AMOUNT_RE.exec(text))) {
    const before = text.slice(Math.max(0, m.index - 22), m.index).toLowerCase();
    const isBalance = /(avail|bal|balance|limit|available)\W{0,3}[a-z ]{0,10}$/.test(before);
    out.push({ value: parseAmount(m[1]), index: m.index, end: m.index + m[0].length, isBalance });
  }
  return out.filter((a) => a.value !== null);
}

const MERCHANT_STOP = /\s+(?:from|on|using|with|for|via|ref(?:erence)?|avail(?:able)?|bal(?:ance)?|card|acc(?:ount)?|a\/c|at\s+\d|in\s+the|is\s|was\s|has\s|\d{1,2}[:h]\d{2}|\d{1,2}\s?[A-Za-z]{3}\b|\d{1,2}\/\d{1,2})|[.;:!|]\s|[.;!|]$|,|\s-\s|\(|\n/i;

function cleanMerchant(raw) {
  if (!raw) return '';
  let s = raw.trim();
  const stop = s.search(MERCHANT_STOP);
  if (stop > 0) s = s.slice(0, stop);
  s = s
    .replace(/[*#]+\d*/g, ' ')
    .replace(/\b(pos|purchase|card|pty|ltd|za|rsa)\b/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-:@]+|[\s\-:.]+$/g, '')
    .trim();
  return normalizeMerchant(s);
}

/** Title-case merchant names consistently, keep short brand acronyms upper-case. */
export function normalizeMerchant(name) {
  if (!name) return '';
  const KEEP_UPPER = new Set(['KFC', 'FNB', 'MTN', 'DSTV', 'SPAR', 'PEP', 'BP', 'ABSA', 'CNA', 'OK', 'BWH', 'SA']);
  return String(name)
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 48)
    .split(' ')
    .map((w) => {
      const up = w.toUpperCase();
      if (KEEP_UPPER.has(up.replace(/[^A-Z]/g, ''))) return up;
      if (/\d/.test(w) && w.length <= 3) return w;
      return w.toLowerCase().replace(/(^|[-(])([a-z])/g, (_, a, b) => a + b.toUpperCase());
    })
    .join(' ');
}

function findMerchant(text, amounts) {
  // Absa style: "Absa: CHEQ1234, Pur, 30/11/26 POS PURCHASE, R-450.00, SPAR ROSEBANK, Total Avail Bal R..."
  if (/,\s*R\s?-?\d/i.test(text) && text.split(',').length >= 4) {
    const parts = text.split(',').map((p) => p.trim());
    const idx = parts.findIndex((p) => /^(?:R|ZAR)\s?-?\d/i.test(p));
    if (idx > -1 && parts[idx + 1] && !/avail|bal/i.test(parts[idx + 1])) {
      // join split "R1,249.50" fragments: skip pure digit parts
      let j = idx + 1;
      while (parts[j] && /^\d{3}(\.\d{1,2})?$/.test(parts[j])) j++;
      if (parts[j] && !/avail|bal/i.test(parts[j])) return cleanMerchant(parts[j]);
    }
  }
  const patterns = [
    /@\s*([^\n]+)/i,
    /\bat\s+(?!\d)([^\n]+)/i,
    /\bto\s+(?!(?:your|you|the|acc|a\/c|card|\d))([^\n]+)/i,
    /\bfrom\s+(?!(?:your|you|the|acc|a\/c|card|cheq|savings?|main|credit|current|fnb|capitec|absa|nedbank|\d))([^\n]+)/i,
  ];
  // prefer the match closest after the main amount
  const anchor = amounts.length ? amounts[0].end : 0;
  for (const re of patterns) {
    const after = text.slice(anchor);
    const m = re.exec(after) || re.exec(text);
    if (m) {
      const name = cleanMerchant(m[1]);
      if (name && name.length > 1 && !/^(r|zar)?\s?\d/i.test(name)) return name;
    }
  }
  return '';
}

function findAccountHint(text) {
  const m =
    /(?:a\/c|acc(?:ount)?|card|cheq|savs?|crd)[^\d\n]{0,14}?(?:\.{2,}|\*+|x+|ending(?:\s*in)?\s*|no\.?\s*)?\s*(\d{3,6})\b/i.exec(text) ||
    /\b(?:cheq|savs|crd)(\d{3,6})\b/i.exec(text);
  if (m) return m[1].slice(-4);
  const named = /from\s+(?:your\s+)?((?:main|savings?|cheque|credit|current|everyday|flexi|goal)\s*(?:account|card)?)/i.exec(text);
  return named ? normalizeMerchant(named[1]) : '';
}

function detectBank(text) {
  const b = BANKS.find((x) => x.re.test(text));
  return b ? b.label : '';
}

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

function findDate(text, now = new Date()) {
  let d = new Date(now);
  let found = false;
  const dm = /\b(\d{1,2})\s?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i.exec(text);
  const dn = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(text);
  if (dm) {
    d.setMonth(MONTHS[dm[2].toLowerCase()], parseInt(dm[1], 10));
    found = true;
  } else if (dn) {
    const day = parseInt(dn[1], 10);
    const mon = parseInt(dn[2], 10) - 1;
    if (day >= 1 && day <= 31 && mon >= 0 && mon <= 11) {
      d.setMonth(mon, day);
      if (dn[3]) d.setFullYear(dn[3].length === 2 ? 2000 + parseInt(dn[3], 10) : parseInt(dn[3], 10));
      found = true;
    }
  }
  const tm = /\b([01]?\d|2[0-3])[:h]([0-5]\d)\b/.exec(text);
  if (tm) {
    d.setHours(parseInt(tm[1], 10), parseInt(tm[2], 10), 0, 0);
    found = true;
  }
  if (!found || Number.isNaN(d.getTime())) return now.toISOString();
  // SMS dates without a year that land in the future belong to last year
  if (d.getTime() - now.getTime() > 36 * 3600 * 1000) d.setFullYear(d.getFullYear() - 1);
  if (d.getTime() > now.getTime()) d = new Date(now);
  return d.toISOString();
}

/**
 * Parse a bank SMS or Apple Wallet notification.
 * @returns {{is_debit:boolean, reason?:string, amount?:number, merchant?:string, account_label?:string, bank?:string, occurred_at?:string, source?:string, raw_text:string}}
 */
export function parseTransactionText(rawText, { now = new Date(), source } = {}) {
  const raw = String(rawText || '').replace(/\s+/g, ' ').trim();
  const base = { raw_text: raw, is_debit: false };
  if (!raw) return { ...base, reason: 'empty' };
  if (OTP_RE.test(raw)) return { ...base, reason: 'otp' };
  const amounts = findAmounts(raw);
  const txAmounts = amounts.filter((a) => !a.isBalance);
  const hasDebitWord = DEBIT_RE.test(raw);
  if (CREDIT_RE.test(raw) && !/\b(paid from|paid to|purchase|spent)\b/i.test(raw)) return { ...base, reason: 'credit' };
  if (MARKETING_RE.test(raw) && !hasDebitWord) return { ...base, reason: 'marketing' };
  if (!txAmounts.length) return { ...base, reason: amounts.length || BALANCE_ONLY_RE.test(raw) ? 'balance' : 'no-amount' };
  const merchant = findMerchant(raw, txAmounts);
  if (!hasDebitWord && !merchant) return { ...base, reason: 'not-a-purchase' };
  const bank = detectBank(raw);
  const hint = findAccountHint(raw);
  const isWallet = /apple\s*pay|apple\s*wallet|wallet/i.test(raw) || bank === 'Apple Pay';
  return {
    raw_text: raw,
    is_debit: true,
    amount: txAmounts[0].value,
    merchant: merchant || 'Unknown merchant',
    bank,
    account_label: [bank, hint && (/^\d+$/.test(hint) ? `··${hint}` : hint)].filter(Boolean).join(' ') || '',
    occurred_at: findDate(raw, now),
    source: source || (isWallet ? 'wallet' : 'sms'),
  };
}

// ---------- 5-minute cross-source deduplication ----------

const merchantKey = (m) =>
  String(m || '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\b(the|pty|ltd|store|shop|sa|za|rsa)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function bigrams(s) {
  const t = s.replace(/\s/g, '');
  const out = new Map();
  for (let i = 0; i < t.length - 1; i++) {
    const g = t.slice(i, i + 2);
    out.set(g, (out.get(g) || 0) + 1);
  }
  return out;
}

/** Dice similarity on character bigrams (0..1). */
export function merchantSimilarity(a, b) {
  const ka = merchantKey(a);
  const kb = merchantKey(b);
  if (!ka || !kb) return 0;
  if (ka === kb || ka.includes(kb) || kb.includes(ka)) return 1;
  const fa = ka.split(' ')[0];
  const fb = kb.split(' ')[0];
  if (fa.length >= 4 && fa === fb) return 0.9;
  const A = bigrams(ka);
  const B = bigrams(kb);
  let overlap = 0;
  let total = 0;
  for (const [g, n] of A) {
    overlap += Math.min(n, B.get(g) || 0);
    total += n;
  }
  for (const n of B.values()) total += n;
  return total ? (2 * overlap) / total : 0;
}

export function makeDedupeKey(tx) {
  const cents = Math.round((tx.amount || 0) * 100);
  const minuteBucket = Math.floor(new Date(tx.occurred_at).getTime() / (5 * 60 * 1000));
  return `${cents}|${merchantKey(tx.merchant).slice(0, 12)}|${minuteBucket}`;
}

const DEDUPE_WINDOW_MS = 5 * 60 * 1000;
const isUnknown = (m) => !m || /unknown/i.test(m);

/** Find an existing transaction that is the same purchase seen from another source. */
export function findDuplicate(tx, existing) {
  const t = new Date(tx.occurred_at).getTime();
  const cents = Math.round(tx.amount * 100);
  return existing.find((e) => {
    if (Math.round(e.amount * 100) !== cents) return false;
    if (Math.abs(new Date(e.occurred_at).getTime() - t) > DEDUPE_WINDOW_MS) return false;
    if (isUnknown(e.merchant) || isUnknown(tx.merchant)) return true;
    return merchantSimilarity(e.merchant, tx.merchant) >= 0.6;
  });
}

/** Merge a duplicate into the existing record, keeping the richest data from both. */
export function mergeDuplicate(existing, incoming) {
  const better = (a, b) => (isUnknown(a) ? b : !isUnknown(b) && b.length > a.length && merchantSimilarity(a, b) >= 0.6 ? a : a);
  return {
    ...existing,
    merchant: better(existing.merchant, incoming.merchant),
    account_label: existing.account_label || incoming.account_label,
    raw_text: existing.raw_text && incoming.raw_text && existing.raw_text !== incoming.raw_text
      ? `${existing.raw_text}\n— merged ${incoming.source} —\n${incoming.raw_text}`
      : existing.raw_text || incoming.raw_text,
    merged_sources: Array.from(new Set([...(existing.merged_sources || [existing.source]), incoming.source])),
  };
}
