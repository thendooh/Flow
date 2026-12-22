import { useRef, useState } from 'react';
import { Check, MessageSquare, Wallet, Share, Banknote, Sparkles, Trash2, Repeat, Mail, ScanText, Mic, FileSpreadsheet } from 'lucide-react';
import { CategoryIcon } from './ui.jsx';
import { money, timeLabel, shortDateTime, pct } from '../utils/format.js';

export const SOURCE_META = {
  sms: { label: 'Bank SMS', icon: MessageSquare },
  wallet: { label: 'Apple Pay', icon: Wallet },
  email: { label: 'Email / Receipt', icon: Mail },
  ocr: { label: 'Screenshot', icon: ScanText },
  quick: { label: 'Siri / Quick', icon: Mic },
  statement: { label: 'Bank Statement', icon: FileSpreadsheet },
  share: { label: 'Shared', icon: Share },
  manual: { label: 'Added by hand', icon: Banknote },
  recurring: { label: 'Repeats monthly', icon: Repeat },
};

const TRIGGER = 96;
const DELETE_W = 88;

/**
 * iOS-style swipe container.
 * Swipe left: reveals a red Delete button (a long swipe deletes straight away).
 * Swipe right (optional): runs onSwipeRight, e.g. accept the smart guess.
 */
function Swipe({ children, onDelete, onSwipeRight, rightLabel, rounded = '' }) {
  const [dx, setDx] = useState(0);
  const [open, setOpen] = useState(false);
  const s = useRef(null);
  const base = open ? -DELETE_W : 0;
  const onStart = (e) => (s.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, lock: null });
  const onMove = (e) => {
    const st = s.current;
    if (!st) return;
    const mx = e.touches[0].clientX - st.x;
    const my = e.touches[0].clientY - st.y;
    if (st.lock === null && (Math.abs(mx) > 8 || Math.abs(my) > 8)) st.lock = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
    if (st.lock !== 'x') return;
    const min = -window.innerWidth * 0.75;
    const max = onSwipeRight && !open ? 160 : 0;
    setDx(Math.max(min, Math.min(max, base + mx)) - base);
  };
  const onEnd = () => {
    const pos = base + dx;
    s.current = null;
    setDx(0);
    if (pos < -window.innerWidth * 0.5) return onDelete();
    if (pos < -DELETE_W / 2) return setOpen(true);
    setOpen(false);
    if (pos > TRIGGER && onSwipeRight) onSwipeRight();
  };
  const pos = base + dx;
  return (
    <div className={`relative overflow-hidden ${rounded}`}>
      {pos > 0 && (
        <div className="absolute inset-0 flex items-center gap-2 bg-success pl-5 font-medium text-white" style={{ opacity: Math.min(1, pos / TRIGGER) }}>
          <Check size={20} strokeWidth={2.6} /> {rightLabel}
        </div>
      )}
      {pos < 0 && (
        <button
          onClick={onDelete}
          aria-label="Delete"
          className="absolute inset-y-0 right-0 flex items-center justify-end gap-1.5 bg-danger pr-6 font-medium text-white"
          style={{ width: Math.max(DELETE_W, -pos) }}
        >
          <Trash2 size={18} /> Delete
        </button>
      )}
      <div
        className="relative bg-card"
        style={{ transform: `translateX(${pos}px)`, transition: s.current ? 'none' : 'transform .25s' }}
        onTouchStart={onStart}
        onTouchMove={onMove}
        onTouchEnd={onEnd}
        onClickCapture={(e) => {
          if (open) {
            e.stopPropagation();
            e.preventDefault();
            setOpen(false);
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}

/** Inbox card: swipe right to accept the guess, left to delete, or tap the check. */
export function InboxCard({ tx, categories, currency, onOpen, onAccept, onDelete }) {
  const pred = categories.find((c) => c.name === tx.predicted_category);
  const SourceIcon = SOURCE_META[tx.source]?.icon || MessageSquare;
  return (
    <Swipe rounded="rounded-2xl" onDelete={() => onDelete(tx)} onSwipeRight={pred ? () => onAccept(tx) : null} rightLabel={pred?.name}>
      <div className="flex items-center gap-3 p-3.5">
        <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => onOpen(tx)}>
          <CategoryIcon category={pred} size={40} />
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-2">
              <span className="truncate text-[17px] font-medium">{tx.merchant}</span>
              <span className="shrink-0 text-[17px] tabular-nums">{money(tx.amount, currency)}</span>
            </span>
            <span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-secondary">
              <SourceIcon size={13} strokeWidth={1.8} /> <span className="truncate">{shortDateTime(tx.occurred_at)}{tx.account_label ? ` · ${tx.account_label}` : ''}</span>
            </span>
            {pred && (
              <span className="mt-2 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-medium" style={{ background: `${pred.color}18`, color: pred.color }}>
                <Sparkles size={12} strokeWidth={2} /> {pred.name} · {pct(tx.prediction_confidence)}
              </span>
            )}
          </span>
        </button>
        <button
          aria-label={pred ? `Accept ${pred.name}` : 'Choose category'}
          onClick={() => (pred ? onAccept(tx) : onOpen(tx))}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent/10 text-accent active:bg-accent/25"
        >
          <Check size={20} strokeWidth={2.2} />
        </button>
      </div>
    </Swipe>
  );
}

/** Plain list row used in Transactions. Swipe left to delete. */
export function TxListRow({ tx, category, currency, onClick, onDelete, last }) {
  const SourceIcon = SOURCE_META[tx.source]?.icon || MessageSquare;
  return (
    <Swipe onDelete={() => onDelete(tx)}>
      <button onClick={onClick} className="flex min-h-[60px] w-full items-center gap-3 pl-4 text-left active:bg-fill/10">
        <CategoryIcon category={category} size={36} />
        <span className={`flex min-h-[60px] flex-1 items-center gap-2 py-2 pr-4 ${last ? '' : 'border-b border-separator'}`}>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[17px]">{tx.merchant}</span>
            <span className="flex items-center gap-1 text-[13px] text-secondary">
              <SourceIcon size={12} strokeWidth={1.8} />
              <span className="truncate">{category ? category.name : 'Unlabeled'} · {timeLabel(tx.occurred_at)}</span>
            </span>
          </span>
          <span className="shrink-0 text-[17px] tabular-nums">{money(tx.amount, currency)}</span>
        </span>
      </button>
    </Swipe>
  );
}
