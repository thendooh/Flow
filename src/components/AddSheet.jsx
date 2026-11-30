import { useEffect, useState } from 'react';
import { Banknote, ClipboardPaste, PenLine } from 'lucide-react';
import BottomSheet from './BottomSheet.jsx';
import { Button, CategoryChip, Field, Row, Section, inputCls } from './ui.jsx';
import { addTransaction } from '../data/store.js';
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

  const close = () => {
    setView('menu');
    setAmount('');
    setMerchant('');
    setCat(null);
    setSms('');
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
    const r = addTransaction({ amount: a, merchant: merchant || 'Cash', category: cat, source: 'manual', account_label: 'Cash', occurred_at: new Date(when).toISOString(), raw_text: '' });
    toast(r.status === 'merged' ? 'Already logged, merged the duplicate.' : `Added ${merchant || 'cash expense'}`);
    close();
  };

  const saveSms = () => {
    const r = ingestText(sms, 'sms');
    toast(r.message, r.ok);
    if (r.ok) close();
  };

  return (
    <BottomSheet open={open} onClose={close} title={view === 'cash' ? 'Cash expense' : view === 'sms' ? 'Paste bank SMS' : 'Add spending'}>
      {view === 'menu' && (
        <Section>
          <Row icon={ClipboardPaste} iconBg="#007AFF" title="Paste Bank SMS" subtitle="1 tap: reads the SMS you just copied" onClick={paste} />
          <Row icon={Banknote} iconBg="#34C759" title="Cash expense" subtitle="Type amount and where" onClick={() => setView('cash')} />
          <Row icon={PenLine} iconBg="#8E8E93" title="Type or paste SMS text" subtitle="If clipboard access is blocked" onClick={() => setView('sms')} last />
        </Section>
      )}
      {view === 'cash' && (
        <div className="space-y-3">
          <Field label="Amount">
            <input className={`${inputCls} text-[22px] font-semibold`} inputMode="decimal" placeholder="0.00" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Field label="Where">
            <input className={inputCls} placeholder="e.g. Taxi rank, Spaza shop" value={merchant} onChange={(e) => setMerchant(e.target.value)} />
          </Field>
          <Field label="When">
            <input className={inputCls} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
          </Field>
          <p className="px-1 pt-1 text-[13px] text-secondary">Category (optional, Smart Label will guess)</p>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <CategoryChip key={c.id} category={c} selected={cat === c.name} onClick={() => setCat(cat === c.name ? null : c.name)} />
            ))}
          </div>
          <Button onClick={saveCash} className="mt-2 w-full">Add expense</Button>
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
