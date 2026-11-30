import { useMemo, useState } from 'react';
import { Plus, Inbox as InboxIcon, Smartphone, ClipboardPaste } from 'lucide-react';
import { ingestText } from '../features/connect/intake.js';
import { LargeTitle, Empty, Button } from '../components/ui.jsx';
import { InboxCard } from '../components/TxRow.jsx';
import TxSheet from '../components/TxSheet.jsx';
import AddSheet from '../components/AddSheet.jsx';
import { labelTransaction } from '../data/store.js';
import { toast } from '../components/Toast.jsx';

export default function InboxTab({ state, goConnect }) {
  const { transactions, categories, settings } = state;
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(false);
  const items = useMemo(
    () => transactions.filter((t) => t.status === 'unlabeled').sort((a, b) => new Date(b.occurred_at) - new Date(a.occurred_at)),
    [transactions]
  );
  const pasteNow = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text || !text.trim()) return toast('Clipboard is empty. Copy a bank SMS first.', false);
      const r = ingestText(text, 'sms');
      toast(r.message, r.ok);
    } catch {
      setAdding(true);
      toast('Paste was blocked. Use + → Type or paste SMS text.', false);
    }
  };
  const accept = (tx) => {
    if (!tx.predicted_category) return setOpen(tx);
    labelTransaction(tx.id, tx.predicted_category);
    toast(`${tx.merchant} → ${tx.predicted_category}`);
  };
  return (
    <div className="pb-tabbar">
      <LargeTitle
        title="Inbox"
        subtitle={items.length ? `${items.length} to sort · swipe right to accept` : 'All sorted'}
        right={
          <div className="mb-1 flex items-center gap-2">
            <button aria-label="Paste bank SMS" onClick={pasteNow} className="flex h-11 items-center gap-1.5 rounded-full bg-accent/15 px-3.5 text-[15px] font-semibold text-accent active:opacity-70">
              <ClipboardPaste size={18} /> Paste
            </button>
            <button aria-label="Add spending" onClick={() => setAdding(true)} className="flex h-11 w-11 items-center justify-center rounded-full bg-accent text-white shadow active:opacity-70">
              <Plus size={24} strokeWidth={2.6} />
            </button>
          </div>
        }
      />
      <div className="space-y-3 px-4 pt-2">
        {items.map((tx) => (
          <InboxCard key={tx.id} tx={tx} categories={categories} currency={settings.currency} onOpen={setOpen} onAccept={accept} />
        ))}
        {!items.length && (
          <Empty icon={InboxIcon} title="Inbox zero" text="New bank SMS and Apple Pay purchases land here. High-confidence ones are labeled for you.">
            <div className="mt-5 flex w-full max-w-xs flex-col gap-2">
              <Button variant="tinted" onClick={() => setAdding(true)}><Plus size={18} /> Add spending</Button>
              <Button variant="plain" onClick={goConnect}><Smartphone size={18} /> Connect your iPhone</Button>
            </div>
          </Empty>
        )}
      </div>
      <TxSheet tx={open} categories={categories} currency={settings.currency} mode="label" onClose={() => setOpen(null)} />
      <AddSheet open={adding} onClose={() => setAdding(false)} categories={categories} />
    </div>
  );
}
