const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const num = (v, min, max) =>
  Number(v).toLocaleString('en-US', { minimumFractionDigits: min, maximumFractionDigits: max });

/** Display-only formatting: all arithmetic is done by the backend. */
export const money = (v) => `৳${num(v ?? 0, 2, 2)}`;
export const signedMoney = (v) => {
  const n = Number(v ?? 0);
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}৳${num(Math.abs(n), 2, 2)}`;
};
export const rate = (v) => `৳${num(v ?? 0, 2, 4)}`;
export const int = (v) => num(v ?? 0, 0, 0);

export function monthLabel(m, short = false) {
  if (!m) return '';
  const [y, mo] = m.split('-').map(Number);
  const name = MONTHS[mo - 1];
  return short ? `${name.slice(0, 3)} ${y}` : `${name} ${y}`;
}

export function dateLabel(d) {
  if (!d) return '';
  const [y, m, day] = d.split('-').map(Number);
  return `${day} ${MONTHS[m - 1].slice(0, 3)} ${y}`;
}

export function weekdayLabel(d) {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, m - 1, day).toLocaleDateString('en-US', { weekday: 'long' });
}

const pad = (n) => String(n).padStart(2, '0');
export const toISODate = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
export const todayISO = () => toISODate(new Date());

export function addDays(iso, delta) {
  const [y, m, d] = iso.split('-').map(Number);
  return toISODate(new Date(y, m - 1, d + delta));
}

export function addMonths(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}`;
}

export const initials = (name = '') =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');

export const STATUS = {
  RECEIVABLE: { label: 'Receivable', cls: 'bg-receivable-soft text-receivable ring-receivable/20' },
  PAYABLE: { label: 'Payable', cls: 'bg-payable-soft text-payable ring-payable/20' },
  SETTLED: { label: 'Settled', cls: 'bg-slate-100 text-slate-600 ring-slate-300/40' },
};

/** Default date shown in a form for the selected month. */
export function defaultDateFor(month, currentMonth) {
  return month === currentMonth ? todayISO() : `${month}-01`;
}
