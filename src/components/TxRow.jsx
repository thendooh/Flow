import { useRef, useState } from 'react';
import { Check, MessageSquare, Wallet, Share, Banknote, Sparkles } from 'lucide-react';
import { CategoryIcon } from './ui.jsx';
import { money, timeLabel, shortDateTime, pct } from '../utils/format.js';

export const SOURCE_META = {
  sms: { label: 'Bank SMS', icon: MessageSquare },
  wallet: { label: 'Apple Pay', icon: Wallet },
  share: { label: 'Shared', icon: Share },
  manual: { label: 'Cash / manual', icon: Banknote },
};

/** Inbox card: swipe right to accept the prediction, or tap the check. */
export function InboxCard({ tx, categories, currency, onOpen, onAccept }) {
  const [dx, setDx] = useState(0);
  const s = useRef(null);
  const pred = categories.find((c) => c.name === tx.predicted_category);
  const SourceIcon = SOURCE_META[tx.source]?.icon || MessageSquare;
  const onStart = (e) => (s.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, lock: null });
  const onMove = (e) => {
    const st = s.current;
    if (!st) return;
    const mx = e.touches[0].clientX - st.x;
    const my = e.touches[0].clientY - st.y;
    if (st.lock === null && (Math.abs(mx) > 8 || Math.abs(my) > 8)) st.lock = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
    if (st.lock === 'x') setDx(Math.max(0, Math.min(mx, 160)));
  };
  const onEnd = () => {
    if (dx > 96 && pred) onAccept(tx);
    setDx(0);
    s.current = null;
  };
  return (
    <div className="relative overflow-hidden rounded-2xl bg-success">
      <div className="absolute inset-y-0 left-0 flex items-center gap-2 pl-5 font-semibold text-white" style={{ opacity: Math.min(1, dx / 96) }}>
        <Check size={22} strokeWidth={3} /> {pred ? pred.name : 'No guess'}
      </div>
      <div
        className="relative flex items-center gap-3 bg-card p-3.5"
        style={{ transform: `translateX(${dx}px)`, transition: s.current ? 'none' : 'transform .25s' }}
        onTouchStart={onStart}
        onTouchMove={onMove}
        onTouchEnd={onEnd}
      >
        <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => onOpen(tx)}>
          <CategoryIcon category={pred} size={40} />
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-2">
              <span className="truncate text-[17px] font-semibold">{tx.merchant}</span>
              <span className="shrink-0 text-[17px] font-semibold tabular-nums">{money(tx.amount, currency)}</span>
            </span>
            <span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-secondary">
              <SourceIcon size={13} /> <span className="truncate">{shortDateTime(tx.occurred_at)}{tx.account_label ? ` · ${tx.account_label}` : ''}</span>
            </span>
            {pred && (
              <span className="mt-2 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-semibold" style={{ background: `${pred.color}22`, color: pred.color }}>
                <Sparkles size={12} strokeWidth={2.6} /> {pred.name} · {pct(tx.prediction_confidence)}
              </span>
            )}
          </span>
        </button>
        <button
          aria-label={pred ? `Accept ${pred.name}` : 'Choose category'}
          onClick={() => (pred ? onAccept(tx) : onOpen(tx))}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent/10 text-accent active:bg-accent/25"
        >
          <Check size={22} strokeWidth={2.8} />
        </button>
      </div>
    </div>
  );
}

/** Plain list row used in Transactions. */
export function TxListRow({ tx, category, currency, onClick, last }) {
  const SourceIcon = SOURCE_META[tx.source]?.icon || MessageSquare;
  return (
    <button onClick={onClick} className="flex min-h-[60px] w-full items-center gap-3 pl-4 text-left active:bg-fill/20">
      <CategoryIcon category={category} size={36} />
      <span className={`flex min-h-[60px] flex-1 items-center gap-2 py-2 pr-4 ${last ? '' : 'border-b border-separator/70'}`}>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[17px]">{tx.merchant}</span>
          <span className="flex items-center gap-1 text-[13px] text-secondary">
            <SourceIcon size={12} />
            <span className="truncate">{category ? category.name : 'Unlabeled'} · {timeLabel(tx.occurred_at)}</span>
          </span>
        </span>
        <span className="shrink-0 text-[17px] tabular-nums">{money(tx.amount, currency)}</span>
      </span>
    </button>
  );
}
