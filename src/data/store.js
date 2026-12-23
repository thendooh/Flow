// Local-first store. Everything lives in this browser's localStorage, on the phone.
import { useSyncExternalStore } from 'react';
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS, IOS_COLORS, seedTransactions } from './defaults.js';
import { uuid } from '../utils/format.js';
import { findDuplicate, makeDedupeKey, mergeDuplicate, normalizeMerchant } from '../parser/transactionParser.js';
import { createSeededModel, partialFit, predict, renameClass } from '../ml/naiveBayesClassifier.js';

const KEY = 'flowbudget.v1';
let state = null;
const listeners = new Set();

function safeRead() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage full or blocked: keep working in memory */
  }
}

function set(next) {
  state = next;
  persist();
  listeners.forEach((l) => l());
}

const example = (tx) => ({ merchant: tx.merchant, raw_text: tx.raw_text, amount: tx.amount, occurred_at: tx.occurred_at });

function buildTransaction(input, model, categories, settings) {
  const tx = {
    id: input.id || uuid(),
    amount: Math.round(Math.abs(Number(input.amount) || 0) * 100) / 100,
    currency: input.currency || settings.currency || 'ZAR',
    merchant: normalizeMerchant(input.merchant) || 'Unknown merchant',
    occurred_at: input.occurred_at || new Date().toISOString(),
    source: input.source || 'manual',
    account_label: input.account_label || '',
    raw_text: input.raw_text || '',
    category: input.category || null,
    predicted_category: null,
    prediction_confidence: 0,
    note: input.note || '',
    status: input.category ? 'labeled' : 'unlabeled',
    dedupe_key: '',
    trained_label: null,
    created_at: input.created_at || new Date().toISOString(),
  };
  tx.dedupe_key = makeDedupeKey(tx);
  const p = predict(model, example(tx), categories.map((c) => c.name));
  tx.predicted_category = p.label;
  tx.prediction_confidence = p.confidence;
  if (!tx.category && settings.auto_apply_high_confidence && p.label && p.confidence >= (settings.auto_apply_threshold || 0.8)) {
    tx.category = p.label;
    tx.status = 'labeled';
    tx.auto_labeled = true;
  }
  return tx;
}

function initialState() {
  const settings = { ...DEFAULT_SETTINGS, ml_model_state: createSeededModel(), samples_cleared: true };
  const categories = DEFAULT_CATEGORIES.map((c) => ({ ...c }));
  // Starts empty: the person adds their own spending.
  return { version: 1, transactions: [], categories, settings, recurring: [] };
}

/** Sample entries built like real ones (used by "Load sample data"). */
function sampleTransactions(model, categories, settings) {
  const transactions = [];
  for (const s of seedTransactions()) {
    const tx = buildTransaction({ ...s, category: null }, model, categories, { ...settings, auto_apply_high_confidence: false });
    if (s.category) {
      tx.category = s.category;
      tx.status = 'labeled';
      tx.trained_label = s.category;
      model = partialFit(model, example(tx), s.category);
    }
    transactions.push(tx);
  }
  return { transactions, model };
}

const isSample = (t) => seedTransactions().some((s) => s.merchant === t.merchant && Math.abs(s.amount - t.amount) < 0.005 && s.raw_text === t.raw_text);

/** One-time clean-up: phones that installed the first version still hold the 8 sample entries. */
function removeOldSamples(st) {
  if (st.settings.samples_cleared) return st;
  const kept = st.transactions.filter((t) => !isSample(t));
  let model = createSeededModel();
  const transactions = kept.map((t) => {
    if (t.trained_label) model = partialFit(model, example(t), t.trained_label);
    return t;
  });
  return { ...st, transactions, settings: { ...st.settings, ml_model_state: model, samples_cleared: true } };
}

export function getState() {
  if (!state) {
    const saved = safeRead();
    if (saved && saved.transactions && saved.categories && saved.settings) {
      state = removeOldSamples({ ...saved, settings: { ...DEFAULT_SETTINGS, ...saved.settings } });
      persist();
      if (!state.settings.ml_model_state || !state.settings.ml_model_state.salt) {
        state.settings = { ...state.settings, ml_model_state: createSeededModel() };
      }
    } else {
      state = initialState();
      persist();
    }
  }
  return state;
}

const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useStore(selector = (s) => s) {
  return selector(useSyncExternalStore(subscribe, getState, getState));
}

// ---------------- actions ----------------

/** Ensure a named category exists locally (used when syncing exports across browsers). */
function ensureCategory(categories, name) {
  const trimmed = String(name || '').trim();
  if (!trimmed) return categories;
  if (categories.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) return categories;
  return [
    ...categories,
    { id: uuid(), name: trimmed, icon: 'Tag', color: IOS_COLORS[categories.length % IOS_COLORS.length], monthly_budget: null },
  ];
}

/** Add a parsed/manual transaction with exact-ID dedupe/enrichment and cross-source dedupe. */
export function addTransaction(input) {
  const s = getState();
  let model = s.settings.ml_model_state;
  const incomingCat = String(input.category || '').trim() || null;
  const categories = incomingCat ? ensureCategory(s.categories, incomingCat) : s.categories;

  // Exact ID match (re-importing a FlowBudget CSV or merging a JSON backup across browsers).
  const exact = input.id ? s.transactions.find((t) => t.id === input.id) : null;
  if (exact) {
    const nextCat = exact.category || incomingCat || null;
    const nextNote = exact.note || String(input.note || '').trim();
    const enrichedCat = !exact.category && !!nextCat;
    const enrichedNote = !exact.note && !!nextNote;
    if (enrichedCat || enrichedNote) {
      const updated = {
        ...exact,
        category: nextCat,
        status: nextCat ? 'labeled' : exact.status,
        note: nextNote,
        auto_labeled: enrichedCat ? false : exact.auto_labeled,
      };
      if (enrichedCat && !exact.trained_label) {
        model = partialFit(model, example(updated), nextCat);
        updated.trained_label = nextCat;
      }
      set({
        ...s,
        categories,
        transactions: s.transactions.map((t) => (t.id === exact.id ? updated : t)),
        settings: { ...s.settings, ml_model_state: model },
      });
      return { status: 'merged', tx: updated };
    }
    return { status: 'merged', tx: exact };
  }

  const tx = buildTransaction({ ...input, category: incomingCat }, model, categories, s.settings);
  if (!(tx.amount > 0)) return { status: 'ignored', reason: 'no-amount' };
  const dup = findDuplicate(tx, s.transactions);
  if (dup) {
    const merged = mergeDuplicate(dup, tx);
    // Preserve incoming category/note when existing duplicate lacks them
    if (!merged.category && tx.category && !tx.auto_labeled) {
      merged.category = tx.category;
      merged.status = 'labeled';
      merged.auto_labeled = false;
      model = partialFit(model, example(merged), tx.category);
      merged.trained_label = tx.category;
    }
    if (!merged.note && tx.note) merged.note = tx.note;
    set({
      ...s,
      categories,
      transactions: s.transactions.map((t) => (t.id === dup.id ? merged : t)),
      settings: { ...s.settings, ml_model_state: model },
    });
    return { status: 'merged', tx: merged };
  }
  let nextModel = model;
  if (tx.category && !tx.auto_labeled) {
    tx.trained_label = tx.category;
    nextModel = partialFit(model, example(tx), tx.category);
  }
  set({
    ...s,
    categories,
    transactions: [tx, ...s.transactions],
    settings: { ...s.settings, ml_model_state: nextModel },
  });
  return { status: 'added', tx };
}

/** Add multiple transactions (e.g. statement import or batch paste) with cross-source dedupe. */
export function addTransactionsBatch(inputs = []) {
  let added = 0;
  let merged = 0;
  let ignored = 0;
  const transactions = [];
  for (const input of inputs) {
    const r = addTransaction(input);
    if (r.status === 'added') {
      added++;
      transactions.push(r.tx);
    } else if (r.status === 'merged') {
      merged++;
      transactions.push(r.tx);
    } else {
      ignored++;
    }
  }
  return { added, merged, ignored, transactions };
}

/** Update a transaction; any category change teaches (or corrects) the model. */
export function updateTransaction(id, patch) {
  const s = getState();
  const old = s.transactions.find((t) => t.id === id);
  if (!old) return;
  let model = s.settings.ml_model_state;
  const next = { ...old, ...patch };
  if (patch.merchant !== undefined) next.merchant = normalizeMerchant(patch.merchant) || 'Unknown merchant';
  if (patch.amount !== undefined) next.amount = Math.round(Math.abs(Number(patch.amount) || 0) * 100) / 100;
  next.status = next.category ? 'labeled' : 'unlabeled';
  if (patch.category !== undefined) next.auto_labeled = false;
  const label = next.category;
  const changedLabel = label !== old.trained_label;
  const changedText = old.trained_label && (next.merchant !== old.merchant || next.amount !== old.amount);
  if (changedLabel || changedText) {
    if (old.trained_label) model = partialFit(model, example(old), old.trained_label, -1);
    if (label) model = partialFit(model, example(next), label, 1);
    next.trained_label = label || null;
  }
  next.dedupe_key = makeDedupeKey(next);
  // Keep linked monthly repeat rule in sync when an entry is edited (fixes Handoff Issue #4).
  const recurring = old.recurring_id
    ? (s.recurring || []).map((r) =>
        r.id === old.recurring_id
          ? {
              ...r,
              merchant: next.merchant,
              amount: next.amount,
              category: next.category,
              account_label: next.account_label,
            }
          : r
      )
    : s.recurring || [];
  set({ ...s, transactions: s.transactions.map((t) => (t.id === id ? next : t)), recurring, settings: { ...s.settings, ml_model_state: model } });
}

export function labelTransaction(id, category, note) {
  const patch = { category };
  if (note !== undefined) patch.note = note;
  updateTransaction(id, patch);
}

/** Deletes and returns the removed entry, so it can be restored with Undo. */
export function deleteTransaction(id) {
  const s = getState();
  const old = s.transactions.find((t) => t.id === id);
  if (!old) return null;
  let model = s.settings.ml_model_state;
  if (old.trained_label) model = partialFit(model, example(old), old.trained_label, -1);
  set({ ...s, transactions: s.transactions.filter((t) => t.id !== id), settings: { ...s.settings, ml_model_state: model } });
  return old;
}

export function restoreTransaction(tx) {
  const s = getState();
  if (!tx || s.transactions.some((t) => t.id === tx.id)) return;
  let model = s.settings.ml_model_state;
  if (tx.trained_label) model = partialFit(model, example(tx), tx.trained_label);
  set({ ...s, transactions: [tx, ...s.transactions], settings: { ...s.settings, ml_model_state: model } });
}

export function loadSampleData() {
  const s = getState();
  const { transactions, model } = sampleTransactions(s.settings.ml_model_state, s.categories, s.settings);
  const fresh = transactions.filter((t) => !s.transactions.some(isSampleOf(t)));
  set({ ...s, transactions: [...fresh, ...s.transactions], settings: { ...s.settings, ml_model_state: model } });
  return fresh.length;
}
const isSampleOf = (t) => (e) => e.merchant === t.merchant && e.amount === t.amount && e.raw_text === t.raw_text;

export function clearSampleData() {
  const s = getState();
  const samples = s.transactions.filter(isSample);
  let model = s.settings.ml_model_state;
  for (const t of samples) if (t.trained_label) model = partialFit(model, example(t), t.trained_label, -1);
  set({ ...s, transactions: s.transactions.filter((t) => !isSample(t)), settings: { ...s.settings, ml_model_state: model } });
  return samples.length;
}

/** Re-run predictions on unlabeled items (after training or category changes). */
export function refreshPredictions() {
  const s = getState();
  const model = s.settings.ml_model_state;
  const names = s.categories.map((c) => c.name);
  const transactions = s.transactions.map((t) => {
    if (t.status === 'labeled') return t;
    const p = predict(model, example(t), names);
    return { ...t, predicted_category: p.label, prediction_confidence: p.confidence };
  });
  set({ ...s, transactions });
}

export function updateSettings(patch) {
  const s = getState();
  set({ ...s, settings: { ...s.settings, ...patch } });
}

export function recordBackup() {
  updateSettings({ last_backup_at: new Date().toISOString() });
}

export function dismissBackupReminder() {
  updateSettings({ backup_reminder_dismissed_at: new Date().toISOString() });
}

export function saveCategory(cat) {
  const s = getState();
  const existing = s.categories.find((c) => c.id === cat.id);
  let { transactions } = s;
  let recurring = s.recurring || [];
  let model = s.settings.ml_model_state;
  if (existing && existing.name !== cat.name) {
    model = renameClass(model, existing.name, cat.name);
    transactions = transactions.map((t) => ({
      ...t,
      category: t.category === existing.name ? cat.name : t.category,
      predicted_category: t.predicted_category === existing.name ? cat.name : t.predicted_category,
      trained_label: t.trained_label === existing.name ? cat.name : t.trained_label,
    }));
    // Keep monthly repeat rules aligned with renamed categories (fixes Handoff Issue #3).
    recurring = recurring.map((r) => (r.category === existing.name ? { ...r, category: cat.name } : r));
  }
  const categories = existing ? s.categories.map((c) => (c.id === cat.id ? { ...cat } : c)) : [...s.categories, { ...cat, id: cat.id || uuid() }];
  set({ ...s, categories, transactions, recurring, settings: { ...s.settings, ml_model_state: model } });
}

export function deleteCategory(id) {
  const s = getState();
  const cat = s.categories.find((c) => c.id === id);
  if (!cat) return;
  const transactions = s.transactions.map((t) =>
    t.category === cat.name || t.predicted_category === cat.name
      ? { ...t, category: t.category === cat.name ? null : t.category, status: t.category === cat.name ? 'unlabeled' : t.status, predicted_category: null, prediction_confidence: 0, trained_label: t.trained_label === cat.name ? null : t.trained_label }
      : t
  );
  // Clear deleted category from monthly repeat rules (fixes Handoff Issue #3).
  const recurring = (s.recurring || []).map((r) => (r.category === cat.name ? { ...r, category: null } : r));
  const model = renameClass(s.settings.ml_model_state, cat.name, null);
  set({ ...s, categories: s.categories.filter((c) => c.id !== id), transactions, recurring, settings: { ...s.settings, ml_model_state: model } });
  refreshPredictions();
}

/** Wipe the brain: new random salt, baseline priors only. */
export function resetModel({ retrain = false } = {}) {
  const s = getState();
  let model = createSeededModel();
  const transactions = s.transactions.map((t) => {
    if (retrain && t.category && !t.auto_labeled) {
      model = partialFit(model, example(t), t.category);
      return { ...t, trained_label: t.category };
    }
    return { ...t, trained_label: null };
  });
  set({ ...s, transactions, settings: { ...s.settings, ml_model_state: model } });
  refreshPredictions();
}

export function importBackup(data) {
  if (!data || !Array.isArray(data.transactions) || !Array.isArray(data.categories) || !data.settings) throw new Error('This file is not a FlowBudget backup.');
  const settings = { ...DEFAULT_SETTINGS, ...data.settings };
  if (!settings.ml_model_state || !settings.ml_model_state.salt) settings.ml_model_state = createSeededModel();
  set({ version: 1, transactions: data.transactions, categories: data.categories, settings, recurring: Array.isArray(data.recurring) ? data.recurring : [] });
}

/**
 * Merge a JSON backup from another browser (e.g. Safari -> Home Screen or Chrome)
 * without overwriting existing local entries.
 */
export function mergeBackup(data) {
  if (!data || !Array.isArray(data.transactions) || !Array.isArray(data.categories) || !data.settings) {
    throw new Error('This file is not a FlowBudget backup.');
  }
  const s = getState();
  let categories = s.categories.slice();
  let categoriesAdded = 0;
  for (const c of data.categories) {
    if (!c || !c.name) continue;
    const exists = categories.some((x) => (c.id && x.id === c.id) || x.name.toLowerCase() === c.name.toLowerCase());
    if (!exists) {
      categories.push({ ...c, id: c.id || uuid() });
      categoriesAdded++;
    }
  }
  if (categoriesAdded > 0) set({ ...s, categories });

  const txRes = addTransactionsBatch(data.transactions);

  const s2 = getState();
  const recurring = (s2.recurring || []).slice();
  let recurringAdded = 0;
  for (const r of Array.isArray(data.recurring) ? data.recurring : []) {
    if (!r || !r.merchant) continue;
    const exists = recurring.some(
      (x) =>
        (r.id && x.id === r.id) ||
        (x.merchant.toLowerCase() === r.merchant.toLowerCase() &&
          Math.round((Number(x.amount) || 0) * 100) === Math.round((Number(r.amount) || 0) * 100) &&
          Number(x.day) === Number(r.day))
    );
    if (!exists) {
      recurring.push({ ...r, id: r.id || uuid() });
      recurringAdded++;
    }
  }
  if (recurringAdded > 0) set({ ...s2, recurring });

  return { added: txRes.added, merged: txRes.merged, categoriesAdded, recurringAdded };
}

export function eraseAll() {
  const s = getState();
  set({ ...initialState(), settings: { ...initialState().settings, appearance: s.settings.appearance } });
}

// ---------------- repeating entries (subscriptions, debit orders) ----------------

/** Same day next month; clamps to the month's last day (31 Jan -> 28/29 Feb). */
export function addMonth(iso, day) {
  const d = new Date(iso);
  const target = day || d.getDate();
  const n = new Date(d.getFullYear(), d.getMonth() + 1, 1, d.getHours(), d.getMinutes());
  const last = new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate();
  n.setDate(Math.min(target, last));
  return n.toISOString();
}

/** Turn monthly repeat on/off for an entry. The next copy appears on the same day next month. */
export function setRepeat(id, on) {
  const s = getState();
  const tx = s.transactions.find((t) => t.id === id);
  if (!tx) return;
  let recurring = (s.recurring || []).filter((r) => r.id !== tx.recurring_id);
  let transactions = s.transactions;
  if (on) {
    const day = new Date(tx.occurred_at).getDate();
    const rule = { id: uuid(), merchant: tx.merchant, amount: tx.amount, category: tx.category, account_label: tx.account_label, day, next_at: addMonth(tx.occurred_at, day) };
    recurring = [...recurring, rule];
    transactions = transactions.map((t) => (t.id === id ? { ...t, recurring_id: rule.id } : t));
  } else {
    transactions = transactions.map((t) => (t.recurring_id && t.recurring_id === tx.recurring_id ? { ...t, recurring_id: null } : t));
  }
  set({ ...s, recurring, transactions });
  runRecurring();
}

export function stopRepeat(ruleId) {
  const s = getState();
  set({ ...s, recurring: (s.recurring || []).filter((r) => r.id !== ruleId), transactions: s.transactions.map((t) => (t.recurring_id === ruleId ? { ...t, recurring_id: null } : t)) });
}

/** Logs every repeat that has come due since the app was last opened. Returns how many were added. */
export function runRecurring(now = new Date()) {
  let added = 0;
  for (let guard = 0; guard < 500; guard++) {
    const s = getState();
    const due = (s.recurring || []).find((r) => new Date(r.next_at) <= now);
    if (!due) break;
    const r = addTransaction({ amount: due.amount, merchant: due.merchant, category: due.category, account_label: due.account_label, source: 'recurring', occurred_at: due.next_at });
    const s2 = getState();
    const transactions = r.tx ? s2.transactions.map((t) => (t.id === r.tx.id ? { ...t, recurring_id: due.id } : t)) : s2.transactions;
    set({ ...s2, transactions, recurring: (s2.recurring || []).map((x) => (x.id === due.id ? { ...x, next_at: addMonth(due.next_at, due.day) } : x)) });
    added++;
  }
  return added;
}
