import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Store } from 'lucide-react';
import { LargeTitle, Section, CategoryIcon } from '../components/ui.jsx';
import Donut from '../components/Donut.jsx';
import { money, periodFor, periodLabel } from '../utils/format.js';

const UNLABELED = { key: '__none', name: 'Unlabeled', color: '#C7C7CC', icon: 'Tag' };

export default function OverviewTab({ state }) {
  const { transactions, categories, settings } = state;
  const cur = settings.currency;
  const startDay = settings.month_start_day || 1;
  const [offset, setOffset] = useState(0);
  const [active, setActive] = useState(null);
  const period = periodFor(new Date(), startDay, offset);

  const data = useMemo(() => {
    const inPeriod = transactions.filter((t) => {
      const d = new Date(t.occurred_at);
      return d >= period.start && d < period.end;
    });
    const total = inPeriod.reduce((s, t) => s + t.amount, 0);
    const byCat = new Map();
    for (const t of inPeriod) {
      const k = t.category || UNLABELED.key;
      byCat.set(k, (byCat.get(k) || 0) + t.amount);
    }
    const segments = [...byCat.entries()]
      .map(([k, v]) => {
        const c = categories.find((x) => x.name === k) || UNLABELED;
        return { key: k, label: c.name, value: v, color: c.color, category: c };
      })
      .sort((a, b) => b.value - a.value);
    const merchants = new Map();
    for (const t of inPeriod) {
      const m = merchants.get(t.merchant) || { name: t.merchant, total: 0, count: 0 };
      m.total += t.amount;
      m.count += 1;
      merchants.set(t.merchant, m);
    }
    const top = [...merchants.values()].sort((a, b) => b.total - a.total).slice(0, 5);
    return { inPeriod, total, segments, top, byCat };
  }, [transactions, categories, period.start.getTime(), period.end.getTime()]);

  const budgets = categories.filter((c) => c.monthly_budget > 0);
  const totalBudget = budgets.reduce((s, c) => s + c.monthly_budget, 0);

  return (
    <div className="pb-tabbar">
      <LargeTitle title="Overview" />
      <div className="px-4">
        <div className="mb-4 flex items-center justify-between rounded-2xl bg-card p-1">
          <button aria-label="Previous period" onClick={() => { setOffset(offset - 1); setActive(null); }} className="flex h-11 w-11 items-center justify-center rounded-xl text-accent active:bg-fill/20">
            <ChevronLeft size={24} />
          </button>
          <span className="text-[17px] font-semibold">{periodLabel(period, startDay)}</span>
          <button aria-label="Next period" disabled={offset >= 0} onClick={() => { setOffset(offset + 1); setActive(null); }} className="flex h-11 w-11 items-center justify-center rounded-xl text-accent active:bg-fill/20 disabled:text-tertiary">
            <ChevronRight size={24} />
          </button>
        </div>

        <Section>
          <div className="p-4">
            <p className="text-[13px] uppercase tracking-wide text-secondary">Total spent</p>
            <p className="text-[34px] font-semibold tracking-tight tabular-nums">{money(data.total, cur)}</p>
            {totalBudget > 0 && (
              <p className="text-[15px] text-secondary">
                of {money(totalBudget, cur, { decimals: 0 })} budgeted · {data.inPeriod.length} transactions
              </p>
            )}
            <div className="mt-5">
              <Donut segments={data.segments} total={data.total} currency={cur} active={active} onSelect={setActive} />
            </div>
            {data.segments.length > 0 && (
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {data.segments.map((s) => (
                  <button key={s.key} onClick={() => setActive(active === s.key ? null : s.key)} className={`flex min-h-[32px] items-center gap-1.5 rounded-full px-2.5 text-[13px] ${active === s.key ? 'bg-fill/20' : ''}`}>
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} /> {s.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </Section>

        {budgets.length > 0 && (
          <Section title="Budgets">
            {budgets.map((c, i) => {
              const spent = data.byCat.get(c.name) || 0;
              const ratio = spent / c.monthly_budget;
              const barColor = ratio >= 1 ? 'rgb(var(--danger))' : ratio >= 0.8 ? 'rgb(var(--warn))' : c.color;
              return (
                <div key={c.id} className={`flex items-center gap-3 py-3 pl-4 ${active && active !== c.name ? 'opacity-50' : ''}`}>
                  <CategoryIcon category={c} size={32} />
                  <div className={`min-w-0 flex-1 pr-4 ${i < budgets.length - 1 ? '' : ''}`}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[15px] font-medium">{c.name}</span>
                      <span className={`shrink-0 text-[13px] tabular-nums ${ratio >= 1 ? 'font-semibold text-danger' : ratio >= 0.8 ? 'font-semibold text-warn' : 'text-secondary'}`}>
                        {money(spent, cur, { decimals: 0 })} / {money(c.monthly_budget, cur, { decimals: 0 })}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-fill/15">
                      <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(100, ratio * 100)}%`, background: barColor }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </Section>
        )}

        <Section title="Top merchants">
          {data.top.length === 0 && <p className="p-4 text-[15px] text-secondary">No spending in this period yet.</p>}
          {data.top.map((m, i) => (
            <div key={m.name} className="flex min-h-[52px] items-center gap-3 pl-4">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-fill/15 text-[13px] font-semibold text-secondary">{i + 1}</span>
              <div className={`flex min-h-[52px] flex-1 items-center gap-2 pr-4 ${i < data.top.length - 1 ? 'border-b border-separator/70' : ''}`}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[17px]">{m.name}</p>
                  <p className="text-[13px] text-secondary">{m.count} {m.count === 1 ? 'purchase' : 'purchases'}</p>
                </div>
                <span className="text-[17px] tabular-nums">{money(m.total, cur)}</span>
              </div>
            </div>
          ))}
        </Section>
      </div>
    </div>
  );
}
