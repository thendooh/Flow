// South African bank SMS, Email Alert, Digital Receipt, Notification OCR & Quick Expense parser.
// Pure functions, no DOM: also runs under `node --test`.

export const BANKS = [
  { id: 'fnb', label: 'FNB', re: /\bfnb\b|first national|incontact/i },
  { id: 'capitec', label: 'Capitec', re: /capitec/i },
  { id: 'standard', label: 'Standard Bank', re: /standard\s*bank|\bsbsa\b|myupdates/i },
  { id: 'absa', label: 'Absa', re: /\babsa\b/i },
  { id: 'nedbank', label: 'Nedbank', re: /nedbank/i },
  { id: 'tyme', label: 'TymeBank', re: /tyme\s*bank|\btyme\b/i },
  { id: 'discovery', label: 'Discovery Bank', re: /discovery/i },
  { id: 'investec', label: 'Investec', re: /\binvestec\b/i },
  { id: 'african', label: 'African Bank', re: /african\s*bank/i },
  { id: 'applepay', label: 'Apple Pay', re: /apple\s*pay|apple\s*wallet/i },
];

const KNOWN_MERCHANTS = [
  { re: /\buber\s*eats\b/i, label: 'Uber Eats' },
  { re: /\bmr\s*d(?:\s*food)?\b/i, label: 'Mr D' },
  { re: /\bcheckers\s*sixty\s*60\b|\bsixty60\b/i, label: 'Checkers Sixty60' },
  { re: /\bwoolworths\s*dash\b/i, label: 'Woolworths Dash' },
  { re: /\btakealot\b/i, label: 'Takealot' },
  { re: /\buber\b/i, label: 'Uber' },
  { re: /\bbolt\b/i, label: 'Bolt' },
  { re: /\bapple\s*(?:bill|store|music|services|receipt)?\b|\bicloud\+?\b|\bapp\s*store\b/i, label: 'Apple' },
  { re: /\bnetflix\b/i, label: 'Netflix' },
  { re: /\bspotify\b/i, label: 'Spotify' },
  { re: /\byoutube\s*(?:premium|music)?\b/i, label: 'YouTube' },
  { re: /\bshowmax\b/i, label: 'Showmax' },
  { re: /\bdstv\b/i, label: 'DSTV' },
  { re: /\bgoogle\s*(?:play|one|workspace)\b/i, label: 'Google Play' },
  { re: /\bamazon(?:\.co\.za|\.com)?\b/i, label: 'Amazon' },
  { re: /\bsuperbalist\b/i, label: 'Superbalist' },
  { re: /\bmakro\b/i, label: 'Makro' },
  { re: /\bvodacom\b/i, label: 'Vodacom' },
  { re: /\bmtn\b/i, label: 'MTN' },
  { re: /\btelkom\b/i, label: 'Telkom' },
  { re: /\brain\b/i, label: 'Rain' },
  { re: /\beskom\b/i, label: 'Eskom' },
  { re: /\bcity\s*power\b/i, label: 'City Power' },
  { re: /\bwoolworths(?:\s*food)?\b/i, label: 'Woolworths Food' },
  { re: /\bpick\s*n\s*pay\b/i, label: 'Pick n Pay' },
  { re: /\bdis[-\s]?chem\b/i, label: 'Dis-Chem' },
  { re: /\bclicks\b/i, label: 'Clicks' },
];

const OTP_RE = /\b(otp|one[\s-]?time[\s-]?(pin|password)|verification code|security code|do not share|never share|auth(entication)? code)\b/i;
const CREDIT_RE = /\b(paid into|credited|credit(ed)? to|received|deposit(ed)?|incoming|refund(ed)?|reversal|reversed|inward|salary|transfer(red)? (in|into)|has been paid to your)\b/i;
const MARKETING_RE = /\b(win|winner|offer|promo(tion)?|apply now|t&cs?|terms apply|reply stop|opt[\s-]?out|congratulations|you qualify|pre-?approved|limited time|visit www|download the app)\b/i;
const STRONG_RECEIPT_RE = /\b(grand\s*total|order\s*total|total\s*(?:charged|paid|billed|due|amount)|amount\s*paid|your\s+receipt|tax\s+invoice|payment\s+confirmation|billed\s+to\s+card|thank\s+you\s+for\s+your\s+(?:order|purchase|payment)|e-?receipt|charged\s+to)\b/i;
const DEBIT_RE = /\b(purchase|purch|pur|spent|spend|paid|payment|reserved|withdrawal|withdrawn|debit(ed)?|deducted|bought|tap(ped)?|card transaction|pos|apple pay|cash ?send|eft|debit order|billed|charged|order total|total paid|receipt|invoice)\b/i;
const BALANCE_ONLY_RE = /\b(balance|bal|avail(able)?)\b/i;

// R1,249.50 | R 85.00 | ZAR 1 249,50 | R-450.00 | R85
const AMOUNT_RE = /(?<![A-Za-z])(?:ZAR|R)\s?-?\s?(\d{1,3}(?:[ ,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?!\d)/gi;
const TOTAL_LABEL_RE = /(?:grand\s*total|total\s*charged|total\s*paid|amount\s*paid|order\s*total|total\s*due|total\s*billed|billed(?:\s*amount)?|charged|(?<!sub[\s-]?)total)\s*[:=-]?\s*(?:ZAR|R)?\s?-?\s?(\d{1,3}(?:[ ,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)/gi;

/** Parse "1,249.50", "1 249,50", "R85", "85.00" into a positive number. */
export function parseAmount(input) {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') return Number.isFinite(input) && input !== 0 ? Math.round(Math.abs(input) * 100) / 100 : null;
  let s = String(input).replace(/zar|r(?=\s?-?\d)|\s|\u00a0|-/gi, '').replace(/[^\d.,]/g, '');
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

function findBestTotalAmount(text) {
  TOTAL_LABEL_RE.lastIndex = 0;
  let best = null;
  let bestPriority = -1;
  let m;
  while ((m = TOTAL_LABEL_RE.exec(text))) {
    const rawMatch = m[0].toLowerCase();
    const before = text.slice(Math.max(0, m.index - 12), m.index).toLowerCase();
    if (/sub[\s-]*$/.test(before) || /subtotal/.test(rawMatch)) continue;
    const value = parseAmount(m[1]);
    if (!value) continue;
    let priority = 1;
    if (/grand\s*total|total\s*charged|total\s*paid|amount\s*paid/.test(rawMatch)) priority = 4;
    else if (/order\s*total|total\s*billed|total\s*due/.test(rawMatch)) priority = 3;
    else if (/billed|charged/.test(rawMatch)) priority = 2;
    if (priority > bestPriority || (priority === bestPriority && m.index > (best?.index ?? -1))) {
      bestPriority = priority;
      best = { value, index: m.index, end: m.index + m[0].length, isBalance: false };
    }
  }
  return best;
}

const MERCHANT_STOP = /\s+(?:from|on|using|with|for|via|ref(?:erence)?|avail(?:able)?|bal(?:ance)?|subtotal|grand\s*total|order\s*total|total|delivery|tip|tax|vat|amount\s*paid|order\s*(?:id|no)|date\s*:|card|acc(?:ount)?|a\/c|at\s+\d|in\s+the|is\s|was\s|has\s|\d{1,2}[:h]\d{2}|\d{1,2}\s?[A-Za-z]{3}\b|\d{1,2}\/\d{1,2}|\d{4}[-\/]\d{2}[-\/]\d{2})|[.;:!|]\s|[.;!|]$|,|\s-\s|\(|\n/i;

function cleanMerchant(raw) {
  if (!raw) return '';
  let s = raw.trim();
  const stop = s.search(MERCHANT_STOP);
  if (stop > 0) s = s.slice(0, stop);
  s = s
    .replace(/[*#]+\d*/g, ' ')
    .replace(/\b(pos|purchase|card|pty|ltd|za|rsa|debit|visa|mastercard)\b/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-:@]+|[\s\-:.]+$/g, '')
    .trim();
  return normalizeMerchant(s);
}

/** Title-case merchant names consistently, keep short brand acronyms upper-case. */
export function normalizeMerchant(name) {
  if (!name) return '';
  const KEEP_UPPER = new Set(['KFC', 'FNB', 'MTN', 'DSTV', 'SPAR', 'PEP', 'BP', 'ABSA', 'CNA', 'OK', 'BWH', 'SA', 'EFT', 'ATM']);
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

/** Strip HTML tags, email footer noise, and iOS notification screenshot chrome. */
export function cleanNotificationOcr(text) {
  let s = String(text || '');
  if (!s.trim()) return '';
  // Strip HTML blocks and tags if an HTML email was pasted
  s = s
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|tr|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");

  // Drop common email footer boilerplate starting from unsubscribe/view-in-browser markers
  const lines = s
    .split(/\r?\n/)
    .map((l) => l.replace(/\u00a0/g, ' ').trim())
    .filter((line) => {
      if (!line) return false;
      // iOS status bar / lock screen / notification noise lines
      if (/^(?:5g|4g|3g|lte|edge|wi-?fi|no\s*sim|sos|airplane\s*mode|focus|do\s*not\s*disturb)$/i.test(line)) return false;
      if (/^\d{1,3}\s*%$/.test(line)) return false; // battery %
      if (/^(?:now|\d+\s*[smhd]\s*ago|yesterday|today)$/i.test(line)) return false;
      if (/^(?:notifications?|notification\s*centre|clear|show\s*less|show\s*more|swipe\s*up.*)$/i.test(line)) return false;
      if (/^(?:unsubscribe|manage\s+preferences|view\s+in\s+browser|privacy\s+policy|terms\s+(?:of\s+service|and\s+conditions)|copyright\s+©?)/i.test(line)) return false;
      return true;
    })
    .map((line) =>
      line
        // Strip inline OCR time suffixes like "Standard Bank  now" or "FNB  2m ago"
        .replace(/\s{2,}(?:now|\d+\s*[smhd]\s*ago)$/i, '')
        .replace(/\s+\b(?:now|\d+\s*[smhd]\s*ago)\s*$/i, (m, off, str) => {
          const before = str.slice(0, off).trim();
          return before.length >= 3 && !/(?:until|by|from|at)$/i.test(before) ? '' : m;
        })
    );

  // If the very first line is just an isolated status-bar clock like "09:41", drop it
  if (lines.length > 1 && /^\d{1,2}[:.]\d{2}$/.test(lines[0])) lines.shift();

  return lines.join('\n').trim();
}

function findKnownMerchant(text) {
  for (const m of KNOWN_MERCHANTS) {
    if (m.re.test(text)) return m.label;
  }
  return '';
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
    /\bfrom\s+(?!(?:your|you|the|acc|a\/c|card|cheq|savings?|main|credit|current|fnb|capitec|absa|nedbank|investec|standard|\d))([^\n]+)/i,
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

function findEmailMerchant(text) {
  // Prefer explicit email header fields (Subject / From / Merchant)
  const merchantField = /\b(?:merchant|store|vendor|retailer)\s*[:=-]\s*([^\n]+)/i.exec(text);
  if (merchantField) {
    const name = cleanMerchant(merchantField[1]);
    if (name && name.length > 1) return name;
  }
  const subj = /^subject\s*:\s*(.+)$/im.exec(text);
  if (subj) {
    const knownInSubj = findKnownMerchant(subj[1]);
    if (knownInSubj) return knownInSubj;
    const fromSubj = /\b(?:your|order|receipt|payment|invoice)\s+(?:from|at|to|with)\s+([^\n]+)/i.exec(subj[1]);
    if (fromSubj) {
      const name = cleanMerchant(fromSubj[1]);
      if (name && name.length > 1) return name;
    }
  }
  const fromLine = /^from\s*:\s*([^<\n]+?)(?:\s*<[^>]+>)?\s*$/im.exec(text);
  if (fromLine) {
    const knownInFrom = findKnownMerchant(fromLine[1]);
    if (knownInFrom) return knownInFrom;
    const cleaned = fromLine[1]
      .replace(/\b(no-?reply|billing|receipts?|orders?|notifications?|alerts?|support|info|team|email|mail)\b/gi, '')
      .replace(/["<>]/g, '')
      .trim();
    if (cleaned.length > 2 && !BANKS.some((b) => b.re.test(cleaned))) return normalizeMerchant(cleaned);
  }
  return '';
}

function findAccountHint(text) {
  const m =
    /(?:a\/c|acc(?:ount)?|card|cheq|savs?|crd)[^\d\n]{0,18}?(?:\.{2,}|\*+|x+|ending(?:\s*in)?\s*|no\.?\s*)?\s*(\d{3,6})\b/i.exec(text) ||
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
  // ISO: 2026-12-01 or 2026/12/01
  const iso = /\b(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})\b/.exec(text);
  // 29Nov, 1 Dec 2026, 30 November
  const dm = /\b(\d{1,2})\s?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:[\s,]+(\d{4}))?\b/i.exec(text);
  // Dec 1, 2026 or November 30
  const md = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?(?:[\s,]+(\d{4}))?\b/i.exec(text);
  // 30/11/26 or 30/11/2026
  const dn = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(text);

  if (iso) {
    const yr = parseInt(iso[1], 10);
    const mon = parseInt(iso[2], 10) - 1;
    const day = parseInt(iso[3], 10);
    if (mon >= 0 && mon <= 11 && day >= 1 && day <= 31) {
      d.setFullYear(yr, mon, day);
      found = true;
    }
  } else if (dm) {
    const yr = dm[3] ? parseInt(dm[3], 10) : d.getFullYear();
    d.setFullYear(yr, MONTHS[dm[2].toLowerCase()], parseInt(dm[1], 10));
    found = true;
  } else if (md) {
    const yr = md[3] ? parseInt(md[3], 10) : d.getFullYear();
    d.setFullYear(yr, MONTHS[md[1].toLowerCase()], parseInt(md[2], 10));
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
  // Dates without a year that land in the future belong to last year
  if (d.getTime() - now.getTime() > 36 * 3600 * 1000) d.setFullYear(d.getFullYear() - 1);
  if (d.getTime() > now.getTime()) d = new Date(now);
  return d.toISOString();
}

function looksLikeEmailOrReceipt(text) {
  return /(?:^|\n)(?:subject|from|to)\s*:|grand\s*total|order\s*total|subtotal|tax\s*invoice|your\s+(?:uber(?:\s*eats)?|apple|netflix|spotify|takealot|mr\s*d|checkers\s*sixty60)\s+(?:receipt|order|invoice|statement)|amount\s*paid|total\s*(?:charged|paid|billed)/i.test(text);
}

/**
 * Dedicated parser for bank email alerts (MyUpdates, inContact, etc.) and digital merchant receipts.
 */
export function parseEmailOrReceipt(rawText, { now = new Date(), source = 'email' } = {}) {
  const cleaned = cleanNotificationOcr(rawText);
  const flat = cleaned.replace(/\s+/g, ' ').trim();
  const base = { raw_text: flat, is_debit: false };
  if (!flat) return { ...base, reason: 'empty' };
  if (OTP_RE.test(flat)) return { ...base, reason: 'otp' };

  const hasStrongReceipt = STRONG_RECEIPT_RE.test(flat);
  const hasDebitWord = DEBIT_RE.test(flat) || hasStrongReceipt;
  if (CREDIT_RE.test(flat) && !/\b(paid from|paid to|purchase|spent|total charged|total paid|amount paid|order total)\b/i.test(flat)) {
    return { ...base, reason: 'credit' };
  }
  if (MARKETING_RE.test(flat) && !hasDebitWord) return { ...base, reason: 'marketing' };

  const totalMatch = findBestTotalAmount(cleaned);
  const amounts = findAmounts(flat);
  const txAmounts = amounts.filter((a) => !a.isBalance);
  const chosen = totalMatch || txAmounts[0];
  if (!chosen) return { ...base, reason: amounts.length || BALANCE_ONLY_RE.test(flat) ? 'balance' : 'no-amount' };

  // Prefer explicit "@ / at / to" merchant (e.g. "Woolworths Food" inside "Subject: Standard Bank MyUpdates")
  const explicitMerchant = findMerchant(flat, txAmounts.length ? txAmounts : [chosen]);
  const emailMerchant = findEmailMerchant(cleaned);
  const knownMerchant = findKnownMerchant(flat);
  const bank = detectBank(flat);
  // If email header named a non-bank sender (e.g., Uber Eats) or text has explicit merchant, pick the sharpest one
  let merchant = explicitMerchant || emailMerchant || knownMerchant;
  // For receipts mentioning "Nando's" in body and "Uber Eats" in header, keep the brand from "@ / at" if meaningful
  if (merchant && knownMerchant && /\b(receipt|order|invoice|myupdates|incontact|statement)\b/i.test(merchant)) {
    merchant = knownMerchant;
  }
  if (!merchant && bank && bank !== 'Apple Pay' && !hasDebitWord) return { ...base, reason: 'not-a-purchase' };
  if (!hasDebitWord && !merchant) return { ...base, reason: 'not-a-purchase' };

  const hint = findAccountHint(flat);
  const accountLabel = [bank, hint && (/^\d+$/.test(hint) ? `··${hint}` : hint)].filter(Boolean).join(' ') || (knownMerchant && !bank ? 'Receipt' : '');
  return {
    raw_text: flat,
    is_debit: true,
    amount: chosen.value,
    merchant: merchant || 'Unknown merchant',
    bank,
    account_label: accountLabel,
    occurred_at: findDate(cleaned, now),
    source: source || 'email',
  };
}

/**
 * Parse a bank SMS, Apple Wallet notification, email alert, receipt, or OCR screenshot text.
 * @returns {{is_debit:boolean, reason?:string, amount?:number, merchant?:string, account_label?:string, bank?:string, occurred_at?:string, source?:string, raw_text:string}}
 */
export function parseTransactionText(rawText, { now = new Date(), source } = {}) {
  const cleanedLines = cleanNotificationOcr(rawText);
  if (source === 'email' || (!source && looksLikeEmailOrReceipt(cleanedLines))) {
    return parseEmailOrReceipt(cleanedLines, { now, source: source || 'email' });
  }
  const raw = cleanedLines.replace(/\s+/g, ' ').trim();
  const base = { raw_text: raw, is_debit: false };
  if (!raw) return { ...base, reason: 'empty' };
  if (OTP_RE.test(raw)) return { ...base, reason: 'otp' };
  const amounts = findAmounts(raw);
  const txAmounts = amounts.filter((a) => !a.isBalance);
  const hasStrongReceipt = STRONG_RECEIPT_RE.test(raw);
  const hasDebitWord = DEBIT_RE.test(raw) || hasStrongReceipt;
  if (CREDIT_RE.test(raw) && !/\b(paid from|paid to|purchase|spent|total charged|total paid|amount paid|order total)\b/i.test(raw)) {
    return { ...base, reason: 'credit' };
  }
  if (MARKETING_RE.test(raw) && !hasDebitWord) return { ...base, reason: 'marketing' };
  if (!txAmounts.length) {
    const totalMatch = findBestTotalAmount(cleanedLines);
    if (totalMatch && hasStrongReceipt) {
      return parseEmailOrReceipt(cleanedLines, { now, source: source || 'email' });
    }
    return { ...base, reason: amounts.length || BALANCE_ONLY_RE.test(raw) ? 'balance' : 'no-amount' };
  }
  const merchant = findMerchant(raw, txAmounts) || findKnownMerchant(raw);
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
    occurred_at: findDate(cleanedLines, now),
    source: source || (isWallet ? 'wallet' : 'sms'),
  };
}

/**
 * Parse a concise one-line phrase from Siri, Lock Screen, or Quick Log.
 * Examples: "R185 Uber Eats", "45.50 coffee cash", "uber eats 185",
 *           "R199 Netflix monthly", "spent R250 at Woolworths card", "90 taxi cash #work".
 */
export function parseQuickExpense(rawText, { now = new Date() } = {}) {
  const raw = String(rawText || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  const base = { raw_text: raw, is_debit: false };
  if (!raw) return { ...base, reason: 'empty' };

  // If the phrase looks like a full bank SMS/alert or email receipt, delegate.
  if (/(?:a\/c|avail(?:able)?\s*bal|card\s+ending|paid\s+from|subject:|grand\s*total)/i.test(raw) || (detectBank(raw) && findAmounts(raw).length > 0)) {
    const parsed = parseTransactionText(raw, { now });
    return parsed.is_debit ? { ...parsed, repeats: false, note: '' } : parsed;
  }

  let working = raw;
  let note = '';
  const noteMatch = /\s#([^\n]+)$/.exec(working);
  if (noteMatch) {
    note = noteMatch[1].trim();
    working = working.slice(0, noteMatch.index).trim();
  }

  let repeats = false;
  if (/\b(?:monthly|every\s+month|repeats?(?:\s+monthly)?|recurring)\b/i.test(working)) {
    repeats = true;
    working = working.replace(/\b(?:every\s+month|repeats?\s+monthly|repeats?|monthly|recurring)\b/gi, ' ').trim();
  }

  let account_label = 'Card';
  if (/\bapple\s*pay\b/i.test(working)) {
    account_label = 'Apple Pay';
    working = working.replace(/\bapple\s*pay\b/gi, ' ').trim();
  } else if (/\bcash\b/i.test(working)) {
    account_label = 'Cash';
    working = working.replace(/\bcash\b/gi, ' ').trim();
  } else if (/\beft\b/i.test(working)) {
    account_label = 'EFT';
    working = working.replace(/\beft\b/gi, ' ').trim();
  } else if (/\bcard\b/i.test(working)) {
    account_label = 'Card';
    working = working.replace(/\b(?:on\s+)?card\b/gi, ' ').trim();
  }

  // Find amount with R/ZAR prefix first, otherwise a standalone number
  const prefixed = /(?<![A-Za-z])(?:ZAR|R)\s?(\d{1,3}(?:[ ,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?!\d)/i.exec(working);
  const plainNum = !prefixed ? /(?:^|\s)(\d{1,3}(?:[ ,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?=\s|$)/.exec(working) : null;
  const numMatch = prefixed || plainNum;
  if (!numMatch) return { ...base, reason: 'no-amount' };

  const amount = parseAmount(numMatch[1]);
  if (!amount) return { ...base, reason: 'no-amount' };

  let merch = (working.slice(0, numMatch.index) + ' ' + working.slice(numMatch.index + numMatch[0].length))
    .replace(/\b(?:spent|paid|bought|for|at|on|via|with|in|the)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-:]+|[\s\-:]+$/g, '')
    .trim();

  const merchant = normalizeMerchant(merch) || findKnownMerchant(raw) || 'Unknown merchant';
  return {
    raw_text: raw,
    is_debit: true,
    amount,
    merchant,
    bank: '',
    account_label,
    occurred_at: now.toISOString(),
    source: 'quick',
    repeats,
    note,
  };
}

/**
 * Split pasted multi-message text (blank-line blocks or newline-separated bank alerts)
 * and parse every debit transaction.
 * @returns {{ transactions: Array<object>, skipped: number }}
 */
export function parseBatchText(rawText, { now = new Date(), source } = {}) {
  const input = String(rawText || '').trim();
  if (!input) return { transactions: [], skipped: 0 };

  // If it looks like a single email or receipt with headers/totals, parse as one unit
  if (looksLikeEmailOrReceipt(input) && !/\n\s*---+\s*\n/.test(input)) {
    const r = parseTransactionText(input, { now, source: source || 'email' });
    return r.is_debit ? { transactions: [r], skipped: 0 } : { transactions: [], skipped: 1 };
  }

  // Split by explicit horizontal divider or blank lines first
  let chunks = input.split(/\n\s*(?:---+|\*\*\*+)\s*\n|\n\s*\n+/).map((c) => c.trim()).filter(Boolean);

  // If only one block, check if each line is its own bank SMS / alert line (e.g. >= 2 lines with R amounts)
  if (chunks.length === 1) {
    const lines = chunks[0].split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const amountLines = lines.filter((l) => /(?<![A-Za-z])(?:ZAR|R)\s?-?\s?\d/i.test(l));
    if (lines.length >= 2 && amountLines.length >= 2) {
      chunks = lines;
    }
  }

  const transactions = [];
  let skipped = 0;
  for (const chunk of chunks) {
    const r = parseTransactionText(chunk, { now, source });
    if (r.is_debit) transactions.push(r);
    else skipped++;
  }
  return { transactions, skipped };
}

// ---------- Cross-source deduplication ----------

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
const WIDE_DEDUPE_WINDOW_MS = 24 * 60 * 60 * 1000;
const isWideDedupeSource = (src) => src === 'recurring' || src === 'statement';
const isUnknown = (m) => !m || /unknown/i.test(m);

/**
 * Find an existing transaction that is the same purchase seen from another source.
 * Uses ±5 minutes for live alerts, and ±24 hours when matching against a monthly repeat or bank statement.
 */
export function findDuplicate(tx, existing) {
  const t = new Date(tx.occurred_at).getTime();
  const cents = Math.round(tx.amount * 100);
  return existing.find((e) => {
    if (Math.round(e.amount * 100) !== cents) return false;
    const windowMs = isWideDedupeSource(tx.source) || isWideDedupeSource(e.source) ? WIDE_DEDUPE_WINDOW_MS : DEDUPE_WINDOW_MS;
    if (Math.abs(new Date(e.occurred_at).getTime() - t) > windowMs) return false;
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
