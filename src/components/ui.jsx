import { ChevronRight } from 'lucide-react';
import { iconFor } from './icons.js';

export function Section({ title, footer, children, className = '' }) {
  return (
    <section className={`mb-6 ${className}`}>
      {title && <h2 className="px-4 pb-1.5 text-[13px] uppercase tracking-wide text-secondary">{title}</h2>}
      <div className="overflow-hidden rounded-2xl bg-card">{children}</div>
      {footer && <p className="px-4 pt-1.5 text-[13px] leading-snug text-secondary">{footer}</p>}
    </section>
  );
}

export function Row({ icon: Icon, iconBg = 'rgb(var(--accent))', title, subtitle, value, onClick, chevron = !!onClick, danger, children, last }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag onClick={onClick} className={`flex min-h-[44px] w-full items-center gap-3 pl-4 text-left ${onClick ? 'active:bg-fill/20' : ''}`}>
      {Icon && (
        <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[8px] text-white" style={{ background: iconBg }}>
          <Icon size={18} strokeWidth={2.2} />
        </span>
      )}
      <span className={`flex min-h-[44px] flex-1 items-center gap-2 py-2.5 pr-4 ${last ? '' : 'border-b border-separator/70'}`}>
        <span className="min-w-0 flex-1">
          <span className={`block text-[17px] leading-tight ${danger ? 'text-danger' : ''}`}>{title}</span>
          {subtitle && <span className="mt-0.5 block text-[13px] leading-snug text-secondary">{subtitle}</span>}
        </span>
        {value !== undefined && <span className="shrink-0 text-[17px] text-secondary">{value}</span>}
        {children}
        {chevron && <ChevronRight size={18} className="shrink-0 text-tertiary" />}
      </span>
    </Tag>
  );
}

export function Toggle({ checked, onChange, label }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors ${checked ? 'bg-success' : 'bg-fill/30'}`}
    >
      <span className={`absolute left-0 top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-[22px]' : 'translate-x-[2px]'}`} />
    </button>
  );
}

export function Button({ children, onClick, variant = 'primary', className = '', disabled, type = 'button' }) {
  const styles = {
    primary: 'bg-accent text-white',
    tinted: 'bg-accent/15 text-accent',
    plain: 'text-accent',
    danger: 'bg-danger/15 text-danger',
    gray: 'bg-fill/15 text-label',
  };
  return (
    <button type={type} disabled={disabled} onClick={onClick} className={`flex min-h-[50px] items-center justify-center gap-2 rounded-xl px-4 text-[17px] font-semibold transition-opacity active:opacity-60 disabled:opacity-40 ${styles[variant]} ${className}`}>
      {children}
    </button>
  );
}

export function CategoryIcon({ category, size = 36 }) {
  const Icon = iconFor(category?.icon);
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full" style={{ width: size, height: size, background: category ? `${category.color}26` : 'rgb(var(--fill) / 0.15)', color: category?.color || 'rgb(var(--secondary))' }}>
      <Icon size={size * 0.5} strokeWidth={2.2} />
    </span>
  );
}

export function CategoryChip({ category, selected, onClick, small }) {
  const Icon = iconFor(category.icon);
  return (
    <button
      onClick={onClick}
      className={`flex min-h-[44px] items-center gap-1.5 rounded-full border px-3 ${small ? 'text-[15px]' : 'text-[15px]'} font-medium transition-colors`}
      style={selected ? { background: category.color, borderColor: category.color, color: '#fff' } : { borderColor: `${category.color}55`, background: `${category.color}14`, color: category.color }}
    >
      <Icon size={16} strokeWidth={2.4} />
      <span className={selected ? 'text-white' : 'text-label'}>{category.name}</span>
    </button>
  );
}

export function Field({ label, children }) {
  return (
    <label className="block">
      <span className="mb-1 block px-1 text-[13px] text-secondary">{label}</span>
      {children}
    </label>
  );
}

export const inputCls = 'w-full min-h-[44px] rounded-xl bg-fill/15 px-3.5 py-2.5 text-base outline-none placeholder:text-secondary focus:ring-2 focus:ring-accent/50';

export function LargeTitle({ title, right, subtitle }) {
  return (
    <header className="pt-safe sticky top-0 z-20 bg-grouped/85 backdrop-blur-xl">
      <div className="flex items-end justify-between gap-3 px-4 pb-2 pt-3">
        <div className="min-w-0">
          <h1 className="truncate text-[34px] font-bold leading-tight tracking-tight">{title}</h1>
          {subtitle && <p className="text-[15px] text-secondary">{subtitle}</p>}
        </div>
        {right}
      </div>
    </header>
  );
}

export function Empty({ icon: Icon, title, text, children }) {
  return (
    <div className="flex flex-col items-center px-8 py-14 text-center">
      {Icon && <Icon size={44} className="mb-3 text-tertiary" strokeWidth={1.6} />}
      <p className="text-[20px] font-semibold">{title}</p>
      {text && <p className="mt-1 text-[15px] text-secondary">{text}</p>}
      {children}
    </div>
  );
}
