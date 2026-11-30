import { useEffect, useState } from 'react';
import { Sparkles, Trash2, ChevronDown } from 'lucide-react';
import BottomSheet from './BottomSheet.jsx';
import { Button, CategoryChip, Field, inputCls } from './ui.jsx';
import { SOURCE_META } from './TxRow.jsx';
import { money, pct, shortDateTime, toLocalInput } from '../utils/format.js';
import { updateTransaction, deleteTransaction } from '../data/store.js';
import { toast } from './Toast.jsx';

/** Label (Inbox) or full edit (Transactions) bottom sheet. */
export default function TxSheet({ tx, categories, currency, mode = 'label', onClose }) {
  const [cat, setCat] = useState(null);
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState('');
  const [merchant, setMerchant] = useState('');
  const [when, setWhen] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showRaw, setShowRaw] = useState(false);

  useEffect(() => {
    if (!tx) return;
    setCat(tx.category || tx.predicted_category || null);
    setNote(tx.note || '');
    setAmount(String(tx.amount));
    setMerchant(tx.merchant);
    setWhen(toLocalInput(tx.occurred_at));
    setConfirmDelete(false);
    setShowRaw(false);
  }, [tx]);

  if (!tx) return null;
  const edit = mode === 'edit';
  const save = () => {
    const patch = { category: cat, note };
    if (edit) {
      const a = parseFloat(String(amount).replace(',', '.'));
      if (!(a > 0)) return toast('Enter an amount above zero.', false);
      patch.amount = a;
      patch.merchant = merchant;
      if (when) patch.occurred_at = new Date(when).toISOString();
    }
    updateTransaction(tx.id, patch);
    toast(cat ? `Saved as ${cat}. FlowBudget learned from this.` : 'Saved');
    onClose();
  };
  const del = () => {
    if (!confirmDelete) return setConfirmDelete(true);
    deleteTransaction(tx.id);
    toast('Transaction deleted');
    onClose();
  };
  const SourceIcon = SOURCE_META[tx.source]?.icon;

  return (
    <BottomSheet
      open={!!tx}
      onClose={onClose}
      title={edit ? 'Edit transaction' : 'Choose a category'}
      footer={
        <div className="flex gap-3">
          {edit && (
            <Button variant="danger" onClick={del} className={confirmDelete ? 'flex-1' : 'w-[56px]'}>
              <Trash2 size={20} /> {confirmDelete && 'Tap again to delete'}
            </Button>
          )}
          {!confirmDelete && <Button onClick={save} className="flex-1">Save</Button>}
        </div>
      }
    >
      <div className="mb-4 rounded-2xl bg-card p-4 text-center">
        <p className="text-[34px] font-bold tracking-tight tabular-nums">{money(tx.amount, currency)}</p>
        <p className="text-[17px] font-semibold">{tx.merchant}</p>
        <p className="mt-1 flex items-center justify-center gap-1.5 text-[13px] text-secondary">
          {SourceIcon && <SourceIcon size={13} />} {SOURCE_META[tx.source]?.label} · {shortDateTime(tx.occurred_at)}
        </p>
        {tx.account_label && <p className="text-[13px] text-secondary">{tx.account_label}</p>}
        {tx.predicted_category && (
          <p className="mt-2 inline-flex items-center gap-1 text-[13px] font-medium text-accent">
            <Sparkles size={13} /> Smart guess: {tx.predicted_category} · {pct(tx.prediction_confidence)}
          </p>
        )}
      </div>

      <p className="mb-2 px-1 text-[13px] uppercase tracking-wide text-secondary">Category</p>
      <div className="mb-5 flex flex-wrap gap-2">
        {categories.map((c) => (
          <CategoryChip key={c.id} category={c} selected={cat === c.name} onClick={() => setCat(cat === c.name ? null : c.name)} />
        ))}
      </div>

      <div className="space-y-3">
        {edit && (
          <>
            <Field label="Amount">
              <input className={inputCls} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Field label="Merchant">
              <input className={inputCls} value={merchant} onChange={(e) => setMerchant(e.target.value)} />
            </Field>
            <Field label="Date & time">
              <input className={inputCls} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
            </Field>
          </>
        )}
        <Field label="Note">
          <input className={inputCls} placeholder="Add a note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>

      {tx.raw_text && (
        <div className="mt-4">
          <button className="flex min-h-[44px] items-center gap-1 px-1 text-[15px] text-accent" onClick={() => setShowRaw(!showRaw)}>
            Original message <ChevronDown size={16} className={showRaw ? 'rotate-180' : ''} />
          </button>
          {showRaw && <p className="whitespace-pre-wrap rounded-xl bg-card p-3 text-[13px] text-secondary">{tx.raw_text}</p>}
        </div>
      )}
    </BottomSheet>
  );
}
