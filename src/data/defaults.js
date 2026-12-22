// iOS system palette (light mode values)
export const IOS_COLORS = ['#34C759', '#5856D6', '#FF9500', '#FF3B30', '#AF52DE', '#FF2D55', '#5AC8FA', '#00C7BE', '#8E8E93', '#FFCC00', '#A2845E', '#32ADE6'];

export const DEFAULT_CATEGORIES = [
  { id: 'cat-groceries', name: 'Groceries', icon: 'ShoppingCart', color: '#34C759', monthly_budget: 4000 },
  { id: 'cat-transport', name: 'Transport', icon: 'Car', color: '#5856D6', monthly_budget: 2000 },
  { id: 'cat-eating', name: 'Eating out', icon: 'UtensilsCrossed', color: '#FF9500', monthly_budget: 1200 },
  { id: 'cat-bills', name: 'Bills', icon: 'Receipt', color: '#FF3B30', monthly_budget: 3000 },
  { id: 'cat-entertainment', name: 'Entertainment', icon: 'Clapperboard', color: '#AF52DE', monthly_budget: 600 },
  { id: 'cat-health', name: 'Health', icon: 'HeartPulse', color: '#FF2D55', monthly_budget: 800 },
  { id: 'cat-shopping', name: 'Shopping', icon: 'ShoppingBag', color: '#5AC8FA', monthly_budget: 1500 },
  { id: 'cat-savings', name: 'Savings', icon: 'PiggyBank', color: '#00C7BE', monthly_budget: null },
  { id: 'cat-other', name: 'Other', icon: 'CircleEllipsis', color: '#8E8E93', monthly_budget: null },
];

export const DEFAULT_SETTINGS = {
  currency: 'ZAR',
  month_start_day: 1,
  auto_apply_high_confidence: true,
  auto_apply_threshold: 0.8,
  ml_model_state: null,
  onboarded: false,
  appearance: 'light', // 'light' | 'auto' | 'dark'
  samples_cleared: false,
  autolog_sms: false,
  autolog_wallet: false,
  autolog_email: false,
  autolog_quick: false,
  autolog_ocr: false,
  autolog_statement: false,
  wallet_cards: 0,
  last_backup_at: null,
  backup_reminder_dismissed_at: null,
};

const ago = (days, h, m) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};

/** 8 realistic South African transactions: 5 labeled, 3 unlabeled. */
export function seedTransactions() {
  return [
    { amount: 1249.5, merchant: 'Checkers Sixty60', occurred_at: ago(6, 18, 42), source: 'sms', account_label: 'FNB ··4821', category: 'Groceries', raw_text: 'FNB :-) R1,249.50 paid from Cheq a/c..4821 @ Checkers Sixty60. Avail R8,412.10.' },
    { amount: 85, merchant: 'Uber', occurred_at: ago(5, 7, 55), source: 'wallet', account_label: 'Apple Pay', category: 'Transport', raw_text: 'Apple Pay: R85.00 at Uber' },
    { amount: 500, merchant: 'Eskom Prepaid', occurred_at: ago(4, 12, 10), source: 'sms', account_label: 'Capitec Main Account', category: 'Bills', raw_text: 'Capitec: Purchase of R500.00 at Eskom Prepaid from Main Account. Available balance R6,120.30' },
    { amount: 189.9, merchant: "Nando's Rosebank", occurred_at: ago(3, 19, 30), source: 'sms', account_label: 'FNB ··4821', category: 'Eating out', raw_text: "FNB :-) R189.90 paid from Cheq a/c..4821 @ Nando's Rosebank." },
    { amount: 199, merchant: 'Netflix', occurred_at: ago(2, 3, 0), source: 'sms', account_label: 'Discovery Bank ··9034', category: 'Entertainment', raw_text: 'Discovery Bank: R199.00 spent at Netflix on card ...9034.' },
    { amount: 342.75, merchant: 'Woolworths Food', occurred_at: ago(1, 17, 48), source: 'sms', account_label: 'TymeBank', category: null, raw_text: 'TymeBank: You spent R342.75 at Woolworths Food. Your balance is R5,210.00' },
    { amount: 650, merchant: 'Engen Fourways', occurred_at: ago(0, 7, 20), source: 'sms', account_label: 'Standard Bank ··1234', category: null, raw_text: 'Standard Bank: Purchase R650.00 at Engen Fourways on card ending 1234 at 07:20.' },
    { amount: 214.3, merchant: 'Dis-Chem Sandton', occurred_at: ago(0, 11, 5), source: 'wallet', account_label: 'Apple Pay', category: null, raw_text: 'Apple Pay: R214.30 at Dis-Chem Sandton' },
  ];
}
