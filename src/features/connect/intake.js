// Incoming links from iOS Shortcuts, Siri, Share Sheet, clipboard paste, and OCR screenshots.
// New links use private #hash fragments so purchase details never leave the iPhone or reach GitHub's servers:
//   #pay=<amount> at <merchant>
//   #email=<bank email alert or merchant receipt>
//   #sms=<bank SMS>
//   #quick=<short natural phrase, e.g. "R185 Uber Eats" or "45 coffee cash">
//   #ocr=<extracted screenshot text>
//   #statement=<text extracted from a bank statement PDF via Shortcuts>
//   #amount=<amt>&merchant=<name>[&source=wallet]
// Legacy ?query links (?pay=, ?sms=, ?amount=&merchant=, ?text=&title=&url=) remain supported for compatibility.
import {
  parseAmount,
  parseTransactionText,
  parseEmailOrReceipt,
  parseQuickExpense,
  parseBatchText,
  normalizeMerchant,
} from '../../parser/transactionParser.js';
import { parseStatement } from '../../parser/statementParser.js';
import { addTransaction, addTransactionsBatch, setRepeat } from '../../data/store.js';

export const appBaseUrl = () => {
  if (typeof window !== 'undefined' && /^https?:$/.test(window.location.protocol)) {
    return window.location.origin + window.location.pathname;
  }
  return 'https://thendooh.github.io/Flow/';
};

export const magicWalletLink = () => `${appBaseUrl()}#pay=`;
export const magicEmailLink = () => `${appBaseUrl()}#email=`;
export const magicSmsLink = () => `${appBaseUrl()}#sms=`;
export const magicQuickLink = () => `${appBaseUrl()}#quick=`;
export const magicOcrLink = () => `${appBaseUrl()}#ocr=`;
export const magicStatementLink = () => `${appBaseUrl()}#statement=`;

const REASONS = {
  otp: 'That was a one-time PIN, so nothing was logged.',
  credit: 'Money coming in is not logged as spending.',
  balance: 'That was a balance alert, so nothing was logged.',
  marketing: 'That looked like a promo message, so nothing was logged.',
  'no-amount': 'No amount found in that message.',
  'not-a-purchase': 'That message did not look like a purchase.',
  empty: 'Nothing to log.',
};

/** Process text from SMS / clipboard / share. Returns a user-facing result. */
export function ingestText(text, source) {
  const parsed = parseTransactionText(text, { source });
  if (!parsed.is_debit) return { ok: false, message: REASONS[parsed.reason] || 'Nothing to log.' };
  const r = addTransaction(parsed);
  return resultMessage(r);
}

/** Process a bank email alert or merchant digital receipt. */
export function ingestEmail(text) {
  const parsed = parseEmailOrReceipt(text, { source: 'email' });
  if (!parsed.is_debit) return { ok: false, message: REASONS[parsed.reason] || 'No purchase found in that email.' };
  const r = addTransaction(parsed);
  return resultMessage(r);
}

/** Process extracted text from an iOS notification or receipt screenshot. */
export function ingestOcr(text) {
  const parsed = parseTransactionText(text, { source: 'ocr' });
  if (!parsed.is_debit) return { ok: false, message: REASONS[parsed.reason] || 'No purchase found in that screenshot text.' };
  const r = addTransaction(parsed);
  return resultMessage(r);
}

/** Process a concise Siri / Lock Screen / Quick Log phrase. */
export function ingestQuick(text) {
  const parsed = parseQuickExpense(text);
  if (!parsed.is_debit) return { ok: false, message: REASONS[parsed.reason] || 'Try something like "R185 Uber Eats".' };
  const { repeats, ...txInput } = parsed;
  const r = addTransaction(txInput);
  if (r.status === 'added' && repeats) setRepeat(r.tx.id, true);
  if (r.status === 'added' && repeats) {
    const label = r.tx.category ? ` · ${r.tx.category}` : '';
    return { ok: true, message: `Logged ${r.tx.merchant}${label} (repeats monthly)`, tx: r.tx };
  }
  return resultMessage(r);
}

/** Process single or multi-message pasted text (SMS, email, receipt, or quick phrases). */
export function ingestBatch(text, source) {
  const raw = String(text || '').trim();
  if (!raw) return { ok: false, message: 'Nothing to log.' };
  const { transactions, skipped } = parseBatchText(raw, { source });
  if (!transactions.length) {
    // Fallback to quick natural-language expense for single short lines like "R85 Uber"
    if (!/\n/.test(raw)) return ingestQuick(raw);
    return { ok: false, message: ingestText(raw, source).message };
  }
  if (transactions.length === 1 && skipped === 0) {
    const r = addTransaction(transactions[0]);
    return resultMessage(r);
  }
  const res = addTransactionsBatch(transactions);
  const parts = [];
  if (res.added) parts.push(`logged ${res.added}`);
  if (res.merged) parts.push(`merged ${res.merged} duplicate${res.merged === 1 ? '' : 's'}`);
  if (skipped) parts.push(`skipped ${skipped}`);
  const msg = parts.length ? parts.join(', ').replace(/^./, (c) => c.toUpperCase()) : 'Nothing to log.';
  return { ok: res.added + res.merged > 0, message: msg, count: res.added, tx: res.transactions[0] };
}

export function ingestAmountMerchant({ amount, merchant, source = 'wallet', account }) {
  const value = parseAmount(amount);
  if (!value) return { ok: false, message: 'No amount found in that link.' };
  const allowed = ['sms', 'wallet', 'email', 'ocr', 'quick', 'statement', 'share', 'manual'];
  const r = addTransaction({
    amount: value,
    merchant: normalizeMerchant(merchant) || 'Unknown merchant',
    source: allowed.includes(source) ? source : 'wallet',
    account_label: account || (source === 'wallet' ? 'Apple Pay' : ''),
    raw_text: `${source === 'wallet' ? 'Apple Wallet' : 'Link'}: ${amount} at ${merchant || 'unknown'}`,
  });
  return resultMessage(r);
}

/** "R 1 249,50 at Woolworths Food" (built by the Shortcuts Text action) -> wallet purchase. */
export function ingestPay(text) {
  const raw = String(text || '').trim();
  // Tolerates a missing space around "at" (e.g. "R 250,98at Dis-Chem") and non-breaking spaces.
  const m = /^(.*?\d)\s*at\s+(.+)$/is.exec(raw.replace(/\u00a0/g, ' '));
  if (m && parseAmount(m[1])) return ingestAmountMerchant({ amount: m[1], merchant: m[2], source: 'wallet' });
  return ingestText(`Apple Pay: ${raw}`, 'wallet');
}

function resultMessage(r) {
  if (r.status === 'merged') return { ok: true, message: `Already logged ${r.tx.merchant}, merged the duplicate.`, tx: r.tx };
  if (r.status === 'added') {
    const label = r.tx.category ? ` · ${r.tx.category}` : '';
    return { ok: true, message: `Logged ${r.tx.merchant}${label}`, tx: r.tx };
  }
  return { ok: false, message: 'Nothing to log.' };
}

/** Process text extracted from a bank statement PDF (via iOS Shortcuts or paste). */
export function ingestStatementText(text) {
  const res = parseStatement(text, { formatHint: 'pdf' });
  if (!res.transactions.length) return { ok: false, message: 'No spending rows found in that statement.' };
  const batch = addTransactionsBatch(res.transactions);
  const parts = [];
  if (batch.added) parts.push(`Imported ${batch.added} from ${res.bank || 'statement'}`);
  if (batch.merged) parts.push(`merged ${batch.merged} duplicate${batch.merged === 1 ? '' : 's'}`);
  return {
    ok: batch.added + batch.merged > 0,
    message: parts.join(', ') || 'Nothing new to import.',
    count: batch.added,
    tx: batch.transactions[0],
  };
}

const INTAKE_KEYS = ['pay', 'email', 'sms', 'ocr', 'quick', 'statement', 'amount', 'merchant', 'source', 'account', 'title', 'text', 'url'];

/**
 * Parse intake parameters from private #hash fragments and/or legacy ?query strings.
 * Hash values take precedence over query values when both are present.
 */
export function parseIntakeParams(hash = '', search = '') {
  const h = String(hash || '').replace(/^#/, '');
  const s = String(search || '').replace(/^\?/, '');
  const hashParams = new URLSearchParams(h);
  const queryParams = new URLSearchParams(s);
  const hasAny = INTAKE_KEYS.some((k) => hashParams.has(k) || queryParams.has(k));
  if (!hasAny) return null;
  const get = (k) => (hashParams.has(k) ? hashParams.get(k) : queryParams.get(k));
  return {
    pay: get('pay'),
    email: get('email'),
    sms: get('sms'),
    ocr: get('ocr'),
    quick: get('quick'),
    statement: get('statement'),
    amount: get('amount'),
    merchant: get('merchant'),
    source: get('source'),
    account: get('account'),
    shared: [get('title'), get('text'), get('url')].filter(Boolean).join(' '),
  };
}

/** Execute the matching ingester for parsed link parameters. */
export function handleIntakeParams(params) {
  if (!params) return null;
  if (params.pay) return ingestPay(params.pay);
  if (params.email) return ingestEmail(params.email);
  if (params.ocr) return ingestOcr(params.ocr);
  if (params.quick) return ingestQuick(params.quick);
  if (params.statement) return ingestStatementText(params.statement);
  if (params.sms) return ingestText(params.sms, params.source === 'wallet' ? 'wallet' : 'sms');
  if (params.amount) {
    return ingestAmountMerchant({
      amount: params.amount,
      merchant: params.merchant,
      source: params.source || 'wallet',
      account: params.account,
    });
  }
  if (params.shared) return ingestText(params.shared, 'share');
  return null;
}

/**
 * Run on launch, visibilitychange, and hashchange.
 * The URL is cleaned right away, so a refresh (or React StrictMode) never logs twice.
 */
export function handleLaunchIntake() {
  if (typeof window === 'undefined') return null;
  const params = parseIntakeParams(window.location.hash, window.location.search);
  if (!params) return null;
  const result = handleIntakeParams(params);
  try {
    const cleanSearch = new URLSearchParams(window.location.search);
    const keepUpdated = cleanSearch.has('updated');
    const nextUrl = window.location.pathname + (keepUpdated ? `?updated=${cleanSearch.get('updated')}` : '');
    window.history.replaceState(null, '', nextUrl);
  } catch {
    /* ignore */
  }
  return result;
}
