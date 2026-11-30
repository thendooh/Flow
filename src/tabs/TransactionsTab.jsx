import { useMemo, useState } from 'react';
import { Search, X, ChevronDown, List, Check } from 'lucide-react';
import { LargeTitle, Empty } from '../components/ui.jsx';
import { TxListRow, SOURCE_META } from '../components/TxRow.jsx';
import TxSheet from '../components/TxSheet.jsx';
import BottomSheet from '../components/BottomSheet.jsx';
import { deleteWithUndo } from '../data/deleteWithUndo.js';
import { dayKey, dayLabel, money, periodFor } from '../utils/format.js';

const DATE_OPTS = [
  { id: 'all', label: 'All time' },
  { id: 'period', label: 'This budget month' },
  { id: '7', label: 'Last 7 days' },
  { id: '30', label: 'Last 30 days' },
];

export default function TransactionsTab({ state }) {
  const { transactions, categories, settings } = state;
  const cur = settings.currency;
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [src, setSrc] = useState('all');
  const [range, setRange] = useState('all');
  const [picker, setPicker] = useState(null);
  const [open, setOpen] = useState(null);

  const groups = useMemo(() => {
    const now = new Date();
    const p = periodFor(now, settings.month_start_day || 1);
    const query = q.trim().toLowerCase();
    const list = transactions
      .filter((t) => {
        if (cat === '__none' ? t.category : cat !== 'all' && t.category !== cat) return false;
        if (src !== 'all' && t.source !== src) return false;
        const d = new Date(t.occurred_at);
        if (range === 'period' && (d < p.start || d >= p.end)) return false;
        if ((range === '7' || range === '30') && now - d > parseInt(range, 10) * 86400000) return false;
        if (query && !`${t.merchant} ${t.note} ${t.category || ''} ${t.account_label} ${t.amount}`.toLowerCase().includes(query)) return false;
        return true;
      })
      .sort((a, b) => new Date(b.occurred_at) - new Date(a.occurred_at));
    const map = new Map();
    for (const t of list) {
      const k = dayKey(t.occurred_at);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(t);
    }
    return [...map.values()];
  }, [transactions, q, cat, src, range, settings.month_start_day]);

  const pills = [
    { id: 'cat', label: cat === 'all' ? 'Category' : cat === '__none' ? 'Unlabeled' : cat, on: cat !== 'all' },
    { id: 'src', label: src === 'all' ? 'Source' : SOURCE_META[src].label, on: src !== 'all' },
    { id: 'date', label: range === 'all' ? 'Date' : DATE_OPTS.find((d) => d.id === range).label, on: range !== 'all' },
  ];
  const pickerOpts =
    picker === 'cat'
      ? [{ id: 'all', label: 'All categories' }, ...categories.map((c) => ({ id: c.name, label: c.name })), { id: '__none', label: 'Unlabeled' }]
      : picker === 'src'
        ? [{ id: 'all', label: 'All sources' }, ...Object.entries(SOURCE_META).map(([id, m]) => ({ id, label: m.label }))]
        : DATE_OPTS;
  const pickerVal = picker === 'cat' ? cat : picker === 'src' ? src : range;
  const setPickerVal = (v) => (picker === 'cat' ? setCat(v) : picker === 'src' ? setSrc(v) : setRange(v));

  return (
    <div className="pb-tabbar">
      <LargeTitle title="Transactions" />
      <div className="sticky z-10 bg-grouped/85 px-4 pb-2 backdrop-blur-xl" style={{ top: 'calc(env(safe-area-inset-top) + 60px)' }}>
        <div className="relative">
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-secondary" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="min-h-[40px] w-full rounded-xl bg-fill/15 py-2 pl-9 pr-10 text-base outline-none placeholder:text-secondary" />
          {q && (
            <button aria-label="Clear search" onClick={() => setQ('')} className="absolute right-0 top-0 flex h-full w-11 items-center justify-center text-secondary">
              <X size={18} />
            </button>
          )}
        </div>
        <div className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-4">
          {pills.map((p) => (
            <button key={p.id} onClick={() => setPicker(p.id)} className={`flex min-h-[36px] shrink-0 items-center gap-1 rounded-full px-3.5 text-[15px] font-medium ${p.on ? 'bg-accent text-white' : 'bg-card text-label'}`}>
              {p.label} <ChevronDown size={15} />
            </button>
          ))}
          {pills.some((p) => p.on) && (
            <button onClick={() => { setCat('all'); setSrc('all'); setRange('all'); }} className="min-h-[36px] shrink-0 px-2 text-[15px] text-accent">
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="px-4 pt-2">
        {groups.map((g) => {
          const total = g.reduce((s, t) => s + t.amount, 0);
          return (
            <section key={dayKey(g[0].occurred_at)} className="mb-5">
              <div className="flex items-baseline justify-between px-4 pb-1.5 text-[13px] uppercase tracking-wide text-secondary">
                <span>{dayLabel(g[0].occurred_at)}</span>
                <span className="tabular-nums">{money(total, cur)}</span>
              </div>
              <div className="overflow-hidden rounded-2xl bg-card">
                {g.map((t, i) => (
                  <TxListRow key={t.id} tx={t} category={categories.find((c) => c.name === t.category)} currency={cur} onClick={() => setOpen(t)} onDelete={deleteWithUndo} last={i === g.length - 1} />
                ))}
              </div>
            </section>
          );
        })}
        {!groups.length && <Empty icon={List} title="No transactions" text={q || pills.some((p) => p.on) ? 'Nothing matches these filters.' : 'Your spending will show up here.'} />}
      </div>

      <BottomSheet open={!!picker} onClose={() => setPicker(null)} title={picker === 'cat' ? 'Category' : picker === 'src' ? 'Source' : 'Date'}>
        <div className="overflow-hidden rounded-2xl bg-card">
          {pickerOpts.map((o, i) => (
            <button key={o.id} onClick={() => { setPickerVal(o.id); setPicker(null); }} className="flex min-h-[48px] w-full items-center pl-4 text-left active:bg-fill/20">
              <span className={`flex min-h-[48px] flex-1 items-center pr-4 ${i < pickerOpts.length - 1 ? 'border-b border-separator/70' : ''}`}>
                <span className="flex-1 text-[17px]">{o.label}</span>
                {pickerVal === o.id && <Check size={20} className="text-accent" />}
              </span>
            </button>
          ))}
        </div>
      </BottomSheet>
      <TxSheet tx={open} categories={categories} currency={cur} mode="edit" onClose={() => setOpen(null)} />
    </div>
  );
}
