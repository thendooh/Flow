import { useMemo, useState } from 'react';
import { Plus, Inbox as InboxIcon, Smartphone, ClipboardPaste, FileSpreadsheet, ArrowUp } from 'lucide-react';
import { ingestBatch, ingestQuick } from '../features/connect/intake.js';
import { LargeTitle, Empty, Button } from '../components/ui.jsx';
import { InboxCard } from '../components/TxRow.jsx';
import TxSheet from '../components/TxSheet.jsx';
import AddSheet from '../components/AddSheet.jsx';
import StatementImportSheet from '../components/StatementImportSheet.jsx';
import { labelTransaction, loadSampleData } from '../data/store.js';
import { toast } from '../components/Toast.jsx';
import { deleteWithUndo } from '../data/deleteWithUndo.js';

export default function InboxTab({ state, goConnect }) {
  const { transactions, categories, settings } = state;
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(null); // null | 'menu' | 'quick' | 'cash' | 'sms'
  const [stmtOpen, setStmtOpen] = useState(false);
  const [quickInput, setQuickInput] = useState('');

  const items = useMemo(
    () => transactions.filter((t) => t.status === 'unlabeled').sort((a, b) => new Date(b.occurred_at) - new Date(a.occurred_at)),
    [transactions]
  );

  const pasteNow = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text || !text.trim()) return toast('Clipboard is empty. Copy an alert or receipt first.', false);
      const r = ingestBatch(text);
      toast(r.message, r.ok);
    } catch {
      setAdding('sms');
      toast('Paste was blocked. Long-press the box and tap Paste.', false);
    }
  };

  const submitQuick = (e) => {
    e?.preventDefault();
    if (!quickInput.trim()) return;
    const r = ingestQuick(quickInput);
    toast(r.message, r.ok);
    if (r.ok) setQuickInput('');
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
      <div className="space-y-2.5 px-4 pb-1 pt-1">
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={pasteNow}><ClipboardPaste size={20} /> Paste alert</Button>
          <Button variant="tinted" onClick={() => setAdding('menu')}><Plus size={20} /> Add</Button>
        </div>

        <form onSubmit={submitQuick} className="flex items-center gap-2 rounded-2xl bg-card p-1.5 pl-3.5">
          <input
            type="text"
            value={quickInput}
            onChange={(e) => setQuickInput(e.target.value)}
            placeholder='Quick log: "R185 Uber Eats" or "45 coffee cash"'
            className="min-h-[38px] min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-secondary"
          />
          <button
            type="submit"
            aria-label="Quick log expense"
            disabled={!quickInput.trim()}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-white disabled:bg-fill/20 disabled:text-secondary"
          >
            <ArrowUp size={18} strokeWidth={2.5} />
          </button>
        </form>

        <div className="flex items-center justify-center gap-4 pt-0.5 text-[13px] font-medium text-accent">
          <button onClick={() => setStmtOpen(true)} className="inline-flex min-h-[32px] items-center gap-1 active:opacity-60">
            <FileSpreadsheet size={14} /> Import CSV / OFX
          </button>
          <span className="text-separator">|</span>
          <button onClick={goConnect} className="inline-flex min-h-[32px] items-center gap-1 active:opacity-60">
            <Smartphone size={14} /> Auto-logging
          </button>
        </div>
      </div>

      <div className="space-y-3 px-4 pt-2">
        {items.map((tx) => (
          <InboxCard key={tx.id} tx={tx} categories={categories} currency={settings.currency} onOpen={setOpen} onAccept={accept} onDelete={deleteWithUndo} />
        ))}
        {!items.length && (
          transactions.length === 0 ? (
            <Empty icon={InboxIcon} title="No spending yet" text="Set up automatic logging, paste an alert or receipt, or import a bank statement.">
              <div className="mt-4 flex w-full max-w-xs flex-col gap-1.5">
                <Button variant="tinted" onClick={goConnect}><Smartphone size={18} /> Set up auto-logging</Button>
                <Button variant="gray" onClick={() => setStmtOpen(true)}><FileSpreadsheet size={18} /> Import bank statement</Button>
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
      <StatementImportSheet open={stmtOpen} onClose={() => setStmtOpen(false)} />
    </div>
  );
}
