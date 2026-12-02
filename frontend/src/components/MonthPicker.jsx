import { ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react';
import { monthLabel } from '../utils/format.js';

/**
 * Month selector (YYYY-MM). `options` is sorted newest -> oldest. The arrows step
 * through the available months; the select jumps to any of them.
 */
export default function MonthPicker({ value, options, onChange, label = 'Billing month' }) {
  const list = options.includes(value) || !value ? options : [value, ...options];
  const i = list.indexOf(value);
  const older = i >= 0 && i < list.length - 1 ? list[i + 1] : null;
  const newer = i > 0 ? list[i - 1] : null;

  return (
    <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white shadow-card">
      <button
        className="rounded-l-xl p-2.5 text-slate-500 hover:bg-slate-50 hover:text-navy disabled:opacity-30"
        onClick={() => older && onChange(older)}
        disabled={!older}
        aria-label="Previous month"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <label className="relative flex items-center">
        <span className="sr-only">{label}</span>
        <CalendarDays className="pointer-events-none absolute left-2 h-4 w-4 text-brand-700" aria-hidden />
        <select
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          className="num min-h-[40px] cursor-pointer appearance-none bg-transparent py-2 pl-8 pr-3 text-sm font-semibold text-navy focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
        >
          {list.map((m) => (
            <option key={m} value={m}>
              {monthLabel(m)}
            </option>
          ))}
        </select>
      </label>
      <button
        className="rounded-r-xl p-2.5 text-slate-500 hover:bg-slate-50 hover:text-navy disabled:opacity-30"
        onClick={() => newer && onChange(newer)}
        disabled={!newer}
        aria-label="Next month"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}
