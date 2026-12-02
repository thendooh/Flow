// Magic URL + Web Share Target intake.
//   ?sms=<bank sms text>                       (Shortcuts "Message" automation)
//   ?pay=<amount> at <merchant>                (Shortcuts "Transaction" automation, Apple Pay)
//   ?amount=<amt>&merchant=<name>[&source=wallet] (older Apple Pay links, still accepted)
//   ?text=...&title=...&url=...                (share target)
import { parseAmount, parseTransactionText, normalizeMerchant } from '../../parser/transactionParser.js';
import { addTransaction } from '../../data/store.js';

export const appBaseUrl = () => window.location.origin + window.location.pathname;
export const magicSmsLink = () => `${appBaseUrl()}?sms=`;
export const magicWalletLink = () => `${appBaseUrl()}?pay=`;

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

export function ingestAmountMerchant({ amount, merchant, source = 'wallet', account }) {
  const value = parseAmount(amount);
  if (!value) return { ok: false, message: 'No amount found in that link.' };
  const r = addTransaction({
    amount: value,
    merchant: normalizeMerchant(merchant) || 'Unknown merchant',
    source: ['sms', 'wallet', 'share', 'manual'].includes(source) ? source : 'wallet',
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

/**
 * Run on launch and whenever the app comes back to the foreground.
 * The URL is cleaned right away, so a refresh (or React StrictMode) never logs twice.
 */
export function handleLaunchIntake() {
  if (!window.location.search) return null;
  const params = new URLSearchParams(window.location.search);
  if (![...params.keys()].length) return null;
  let result = null;
  const sms = params.get('sms');
  const pay = params.get('pay');
  const amount = params.get('amount');
  const shared = [params.get('title'), params.get('text'), params.get('url')].filter(Boolean).join(' ');
  if (pay) result = ingestPay(pay);
  else if (sms) result = ingestText(sms, params.get('source') === 'wallet' ? 'wallet' : 'sms');
  else if (amount) result = ingestAmountMerchant({ amount, merchant: params.get('merchant'), source: params.get('source') || 'wallet', account: params.get('account') });
  else if (shared) result = ingestText(shared, 'share');
  try {
    window.history.replaceState(null, '', window.location.pathname + window.location.hash);
  } catch {
    /* ignore */
  }
  return result;
}
