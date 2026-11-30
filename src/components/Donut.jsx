import { money } from '../utils/format.js';

/** Interactive SVG donut. segments: [{key,label,value,color}] */
export default function Donut({ segments, total, currency, active, onSelect, size = 220 }) {
  const stroke = 30;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const gap = segments.length > 1 ? 2 : 0;
  let offset = 0;
  const activeSeg = segments.find((s) => s.key === active);
  return (
    <div className="relative mx-auto" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--fill) / 0.12)" strokeWidth={stroke} />
        {total > 0 &&
          segments.map((s) => {
            const len = (s.value / total) * c;
            const dash = Math.max(0, len - gap);
            const el = (
              <circle
                key={s.key}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth={active === s.key ? stroke + 8 : stroke}
                strokeDasharray={`${dash} ${c - dash}`}
                strokeDashoffset={-offset}
                opacity={active && active !== s.key ? 0.35 : 1}
                style={{ transition: 'opacity .2s, stroke-width .2s', cursor: 'pointer' }}
                onClick={() => onSelect(active === s.key ? null : s.key)}
              />
            );
            offset += len;
            return el;
          })}
      </svg>
      <button className="absolute inset-[40px] flex flex-col items-center justify-center rounded-full text-center" onClick={() => onSelect(null)}>
        <span className="max-w-full truncate text-[13px] text-secondary">{activeSeg ? activeSeg.label : 'Total spent'}</span>
        <span className="text-[24px] font-semibold tracking-tight">{money(activeSeg ? activeSeg.value : total, currency, { decimals: 0 })}</span>
        {activeSeg && total > 0 && <span className="text-[13px] text-secondary">{Math.round((activeSeg.value / total) * 100)}% of spend</span>}
      </button>
    </div>
  );
}
