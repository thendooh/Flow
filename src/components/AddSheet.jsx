import { useEffect, useState } from 'react';
import { Banknote, ClipboardPaste, PenLine } from 'lucide-react';
import BottomSheet from './BottomSheet.jsx';
import { Button, CategoryChip, Field, Row, Section, Toggle, inputCls } from './ui.jsx';
import { addTransaction, setRepeat } from '../data/store.js';
import { ingestText } from '../features/connect/intake.js';
import { toLocalInput } from '../utils/format.js';
import { toast } from './Toast.jsx';

/** The "+" action sheet: Cash expense, 1-tap Paste SMS, or type an SMS. */
export default function AddSheet({ open, onClose, categories, initialView = 'menu' }) {
  const [view, setView] = useState(initialView);
  useEffect(() => {
    if (open) {
      setView(initialView);
      setWhen(toLocalInput(new Date().toISOString()));
    }
  }, [open, initialView]);
  const [amount, setAmount] = useState('');
  const [merchant, setMerchant] = useState('');
  const [cat, setCat] = useState(null);
  const [when, setWhen] = useState(toLocalInput(new Date().toISOString()));
  const [sms, setSms] = useState('');
  const [repeat, setRepeatOn] = useState(false);
  const [paidBy, setPaidBy] = useState('Card');

  const close = () => {
    setView('menu');
    setAmount('');
    setMerchant('');
    setCat(null);
    setSms('');
    setRepeatOn(false);
    setPaidBy('Card');
    onClose();
  };

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text || !text.trim()) {
        toast('Your clipboard is empty. Copy a bank SMS first.', false);
        return;
      }
      const r = ingestText(text, 'sms');
      toast(r.message, r.ok);
      if (r.ok) close();
    } catch {
      setView('sms');
      toast('Paste blocked. Long-press the box below and tap Paste.', false);
    }
  };

  const saveCash = () => {
    const a = parseFloat(String(amount).replace(',', '.'));
    if (!(a > 0)) return toast('Enter an amount above zero.', false);
    if (!merchant.trim()) return toast('Enter where you paid, e.g. Netflix or Uber Eats.', false);
    const r = addTransaction({ amount: a, merchant, category: cat, source: 'manual', account_label: paidBy, occurred_at: (isNaN(new Date(when)) ? new Date() : new Date(when)).toISOString(), raw_text: '' });
    if (r.status === 'added' && repeat) setRepeat(r.tx.id, true);
    toast(r.status === 'merged' ? 'Already logged, merged the duplicate.' : repeat ? `Added ${merchant}. It repeats monthly.` : `Added ${merchant}`);
    close();
  };

  const saveSms = () => {
    const r = ingestText(sms, 'sms');
    toast(r.message, r.ok);
    if (r.ok) close();
  };

  return (
    <BottomSheet open={open} onClose={close} title={view === 'cash' ? 'Add spending' : view === 'sms' ? 'Paste bank SMS' : 'Add spending'}>
      {view === 'menu' && (
        <Section>
          <Row icon={ClipboardPaste} iconBg="#007AFF" title="Paste Bank SMS" subtitle="1 tap: reads the SMS you just copied" onClick={paste} />
          <Row icon={Banknote} iconBg="#34C759" title="Add it yourself" subtitle="Online orders, subscriptions or cash" onClick={() => setView('cash')} />
          <Row icon={PenLine} iconBg="#8E8E93" title="Type or paste SMS text" subtitle="If clipboard access is blocked" onClick={() => setView('sms')} last />
        </Section>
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
          <textarea className={`${inputCls} min-h-[140px]`} placeholder="Long-press here and tap Paste, e.g. FNB :-) R85.00 paid from Cheq a/c..1234 @ KFC" value={sms} onChange={(e) => setSms(e.target.value)} />
          <Button onClick={saveSms} disabled={!sms.trim()} className="w-full">Log it</Button>
        </div>
      )}
    </BottomSheet>
  );
}
