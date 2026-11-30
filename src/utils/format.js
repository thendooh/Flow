export const CURRENCIES = [
  { code: 'ZAR', label: 'South African Rand (R)' },
  { code: 'USD', label: 'US Dollar ($)' },
  { code: 'EUR', label: 'Euro (€)' },
  { code: 'GBP', label: 'British Pound (£)' },
  { code: 'BWP', label: 'Botswana Pula (P)' },
  { code: 'NAD', label: 'Namibian Dollar (N$)' },
];

export function money(amount, currency = 'ZAR', { decimals = 2 } = {}) {
  const n = Number(amount) || 0;
  const body = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  const sign = n < 0 ? '-' : '';
  if (currency === 'ZAR') return `${sign}R${body}`;
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(n);
  } catch {
    return `${sign}${currency} ${body}`;
  }
}

export const pct = (x) => `${Math.round((x || 0) * 100)}%`;

const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export function dayLabel(iso) {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (sameDay(d, today)) return 'Today';
  if (sameDay(d, y)) return 'Yesterday';
  return d.toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'short', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

export const timeLabel = (iso) => new Date(iso).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit', hour12: false });

export function shortDateTime(iso) {
  return `${dayLabel(iso)}, ${timeLabel(iso)}`;
}

export const dayKey = (iso) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Budget period that contains `date`, honouring the payday start day. */
export function periodFor(date, startDay = 1, offset = 0) {
  const d = new Date(date);
  let y = d.getFullYear();
  let m = d.getMonth();
  if (d.getDate() < startDay) m -= 1;
  m += offset;
  const start = new Date(y, m, startDay, 0, 0, 0, 0);
  const end = new Date(y, m + 1, startDay, 0, 0, 0, 0);
  return { start, end };
}

export function periodLabel({ start, end }, startDay = 1) {
  if (startDay === 1) return start.toLocaleDateString('en-ZA', { month: 'long', year: 'numeric' });
  const last = new Date(end.getTime() - 1);
  const f = (d) => d.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });
  return `${f(start)} – ${f(last)} ${last.getFullYear()}`;
}

export function toLocalInput(iso) {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function uuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}
