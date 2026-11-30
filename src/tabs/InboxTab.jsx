import { useMemo, useState } from 'react';
import { Plus, Inbox as InboxIcon, Smartphone, ClipboardPaste } from 'lucide-react';
import { ingestText } from '../features/connect/intake.js';
import { LargeTitle, Empty, Button } from '../components/ui.jsx';
import { InboxCard } from '../components/TxRow.jsx';
import TxSheet from '../components/TxSheet.jsx';
import AddSheet from '../components/AddSheet.jsx';
import { labelTransaction, loadSampleData } from '../data/store.js';
import { toast } from '../components/Toast.jsx';
import { deleteWithUndo } from '../data/deleteWithUndo.js';

export default function InboxTab({ state, goConnect }) {
  const { transactions, categories, settings } = state;
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(null); // null | 'cash' | 'sms'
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
      setAdding('sms');
      toast('Paste was blocked. Long-press the box and tap Paste.', false);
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
        subtitle={items.length ? `${items.length} to sort · swipe right to accept, left to delete` : undefined}
      />
      <div className="px-4 pb-1 pt-1">
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={pasteNow}><ClipboardPaste size={20} /> Paste SMS</Button>
          <Button variant="tinted" onClick={() => setAdding('cash')}><Plus size={20} /> Add cash</Button>
        </div>
        <p className="mt-2 px-1 text-center text-[13px] text-secondary">Bank SMS log themselves once auto-logging is set up. Or copy one and tap Paste SMS.</p>
      </div>
      <div className="space-y-3 px-4 pt-2">
        {items.map((tx) => (
          <InboxCard key={tx.id} tx={tx} categories={categories} currency={settings.currency} onOpen={setOpen} onAccept={accept} onDelete={deleteWithUndo} />
        ))}
        {!items.length && (
          transactions.length === 0 ? (
            <Empty icon={InboxIcon} title="No spending yet" text="Your purchases will appear here. Set up auto-logging once, or add your first expense above.">
              <div className="mt-4 flex w-full max-w-xs flex-col gap-1">
                <Button variant="tinted" onClick={goConnect}><Smartphone size={18} /> Set up auto-logging</Button>
                <Button variant="plain" onClick={() => toast(`Added ${loadSampleData()} sample entries. Remove them in Settings.`)}>Try with sample data</Button>
              </div>
            </Empty>
          ) : (
            <Empty icon={InboxIcon} title="All sorted" text="New purchases that need a category show up here. Ones FlowBudget is sure about are sorted for you." />
          )
        )}
      </div>
      <TxSheet tx={open} categories={categories} currency={settings.currency} mode="label" onClose={() => setOpen(null)} />
      <AddSheet open={!!adding} initialView={adding || 'menu'} onClose={() => setAdding(null)} categories={categories} />
    </div>
  );
}
