import { useEffect, useMemo, useState } from 'react';
import { Banknote, ClipboardPaste, PenLine, Mic, FileSpreadsheet, Repeat, Sparkles } from 'lucide-react';
import BottomSheet from './BottomSheet.jsx';
import StatementImportSheet from './StatementImportSheet.jsx';
import { Button, CategoryChip, Field, Row, Section, Toggle, inputCls } from './ui.jsx';
import { addTransaction, setRepeat, useStore } from '../data/store.js';
import { ingestBatch, ingestQuick } from '../features/connect/intake.js';
import { parseQuickExpense } from '../parser/transactionParser.js';
import { predict } from '../ml/naiveBayesClassifier.js';
import { money, toLocalInput } from '../utils/format.js';
import { toast } from './Toast.jsx';

/** The "+" action sheet: Quick log, 1-tap Paste, Bank statement import, Manual add, or Paste box. */
export default function AddSheet({ open, onClose, categories, initialView = 'menu' }) {
  const state = useStore();
  const [view, setView] = useState(initialView);
  const [stmtOpen, setStmtOpen] = useState(false);

  useEffect(() => {
    if (open) {
      if (initialView === 'statement') {
        setStmtOpen(true);
        onClose();
      } else {
        setView(initialView);
        setWhen(toLocalInput(new Date().toISOString()));
      }
    }
  }, [open, initialView]);

  const [amount, setAmount] = useState('');
  const [merchant, setMerchant] = useState('');
  const [cat, setCat] = useState(null);
  const [when, setWhen] = useState(toLocalInput(new Date().toISOString()));
  const [sms, setSms] = useState('');
  const [quick, setQuick] = useState('');
  const [repeat, setRepeatOn] = useState(false);
  const [paidBy, setPaidBy] = useState('Card');

  const close = () => {
    setView('menu');
    setAmount('');
    setMerchant('');
    setCat(null);
    setSms('');
    setQuick('');
    setRepeatOn(false);
    setPaidBy('Card');
    onClose();
  };

  const quickPreview = useMemo(() => {
    if (!quick.trim()) return null;
    const p = parseQuickExpense(quick);
    if (!p.is_debit) return null;
    const pred = predict(
      state.settings.ml_model_state,
      { merchant: p.merchant, raw_text: p.raw_text, amount: p.amount, occurred_at: p.occurred_at },
      categories.map((c) => c.name)
    );
    return { ...p, pred: pred.label };
  }, [quick, categories, state.settings.ml_model_state]);

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text || !text.trim()) {
        toast('Your clipboard is empty. Copy an alert or receipt first.', false);
        return;
      }
      const r = ingestBatch(text);
      toast(r.message, r.ok);
      if (r.ok) close();
    } catch {
      setView('sms');
      toast('Paste blocked. Long-press the box below and tap Paste.', false);
    }
  };

  const saveQuick = () => {
    const r = ingestQuick(quick);
    toast(r.message, r.ok);
    if (r.ok) close();
  };

  const saveCash = () => {
    const a = parseFloat(String(amount).replace(',', '.'));
    if (!(a > 0)) return toast('Enter an amount above zero.', false);
    if (!merchant.trim()) return toast('Enter where you paid, e.g. Netflix or Uber Eats.', false);
    const r = addTransaction({
      amount: a,
      merchant,
      category: cat,
      source: 'manual',
      account_label: paidBy,
      occurred_at: (isNaN(new Date(when)) ? new Date() : new Date(when)).toISOString(),
      raw_text: '',
    });
    if (r.status === 'added' && repeat) setRepeat(r.tx.id, true);
    toast(r.status === 'merged' ? 'Already logged, merged the duplicate.' : repeat ? `Added ${merchant}. It repeats monthly.` : `Added ${merchant}`);
    close();
  };

  const saveSms = () => {
    const r = ingestBatch(sms);
    toast(r.message, r.ok);
    if (r.ok) close();
  };

  const titleMap = {
    menu: 'Add spending',
    quick: 'Quick log',
    cash: 'Add manually',
    sms: 'Paste alert or receipt',
  };

  return (
    <>
      <BottomSheet open={open} onClose={close} title={titleMap[view] || 'Add spending'}>
        {view === 'menu' && (
          <Section>
            <Row icon={Mic} iconBg="#AF52DE" title="Quick log" subtitle="Type a line like “R185 Uber Eats”" onClick={() => setView('quick')} />
            <Row icon={ClipboardPaste} iconBg="#007AFF" title="Paste alert or receipt" subtitle="SMS, email, screenshot text, or multiple at once" onClick={paste} />
            <Row icon={FileSpreadsheet} iconBg="#FF9500" title="Import bank statement" subtitle="PDF, CSV, or OFX from any SA bank (on-device)" onClick={() => { close(); setStmtOpen(true); }} />
            <Row icon={Banknote} iconBg="#34C759" title="Add manually" subtitle="Online orders, subscriptions or cash" onClick={() => setView('cash')} />
            <Row icon={PenLine} iconBg="#8E8E93" title="Paste box (batch)" subtitle="If clipboard access is blocked or pasting many" onClick={() => setView('sms')} last />
          </Section>
        )}

        {view === 'quick' && (
          <div className="space-y-3">
            <Field label="What did you spend?">
              <input
                className={inputCls}
                autoFocus
                placeholder="e.g. R185 Uber Eats or 45 coffee cash"
                value={quick}
                onChange={(e) => setQuick(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && quickPreview && saveQuick()}
              />
            </Field>
            <p className="px-1 text-[13px] text-secondary">
              Add <span className="font-medium text-label">cash</span>, <span className="font-medium text-label">card</span>, <span className="font-medium text-label">monthly</span>, or <span className="font-medium text-label">#note</span> anytime.
            </p>
            {quickPreview && (
              <div className="rounded-2xl bg-card p-3.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[17px] font-semibold">{quickPreview.merchant}</span>
                  <span className="shrink-0 text-[18px] font-semibold tabular-nums">{money(quickPreview.amount, state.settings.currency)}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12px]">
                  <span className="rounded-full bg-fill/15 px-2 py-0.5 text-secondary">{quickPreview.account_label}</span>
                  {quickPreview.pred && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-accent/10 px-2 py-0.5 font-medium text-accent">
                      <Sparkles size={11} /> {quickPreview.pred}
                    </span>
                  )}
                  {quickPreview.repeats && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-warn/15 px-2 py-0.5 font-medium text-warn">
                      <Repeat size={11} /> Monthly
                    </span>
                  )}
                  {quickPreview.note && (
                    <span className="rounded-full bg-fill/15 px-2 py-0.5 text-secondary">#{quickPreview.note}</span>
                  )}
                </div>
              </div>
            )}
            <Button onClick={saveQuick} disabled={!quickPreview} className="w-full">Log it</Button>
          </div>
        )}

        {view === 'cash' && (
          <div className="space-y-3">
            <Field label="Amount">
              <input className={`${inputCls} text-[22px] font-semibold`} inputMode="decimal" placeholder="0.00" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Field label="Where">
              <input className={inputCls} placeholder="e.g. Uber Eats, Netflix, Taxi" value={merchant} onChange={(e) => setMerchant(e.target.value)} />
            </Field>
            <Field label="When">
              <input className={inputCls} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-fill/10 p-1" role="radiogroup" aria-label="Paid with">
              {['Card', 'Cash'].map((m) => (
                <button key={m} role="radio" aria-checked={paidBy === m} onClick={() => setPaidBy(m)} className={`min-h-[40px] rounded-lg text-[15px] ${paidBy === m ? 'bg-card font-medium shadow-sm' : 'text-secondary'}`}>
                  {m}
                </button>
              ))}
            </div>
            <div className="flex min-h-[52px] items-center gap-3 rounded-xl bg-card px-3.5">
              <span className="flex-1">
                <span className="block text-[17px]">Repeats every month</span>
                <span className="block text-[13px] text-secondary">Logs itself on this day each month</span>
              </span>
              <Toggle label="Repeats every month" checked={repeat} onChange={setRepeatOn} />
            </div>
            <p className="px-1 pt-1 text-[13px] text-secondary">Category (optional, Smart Label will guess)</p>
            <div className="flex flex-wrap gap-2">
              {categories.map((c) => (
                <CategoryChip key={c.id} category={c} selected={cat === c.name} onClick={() => setCat(cat === c.name ? null : c.name)} />
              ))}
            </div>
            <Button onClick={saveCash} className="mt-2 w-full">Add</Button>
          </div>
        )}

        {view === 'sms' && (
          <div className="space-y-3">
            <textarea
              className={`${inputCls} min-h-[150px]`}
              placeholder="Paste one or several bank SMS, email alerts, receipts, or screenshot text (blank line between messages)..."
              value={sms}
              onChange={(e) => setSms(e.target.value)}
            />
            <Button onClick={saveSms} disabled={!sms.trim()} className="w-full">Log it</Button>
          </div>
        )}
      </BottomSheet>
      <StatementImportSheet open={stmtOpen} onClose={() => setStmtOpen(false)} />
    </>
  );
}
