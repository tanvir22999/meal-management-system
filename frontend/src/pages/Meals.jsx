import { useEffect, useState } from 'react';
import { CalendarCheck, ChevronLeft, ChevronRight, UtensilsCrossed, CalendarDays, User as UserIcon } from 'lucide-react';
import api, { parseError } from '../api/client.js';
import { useApi } from '../hooks/useApi.js';
import { useMonth } from '../context/MonthContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Avatar, EmptyState, ErrorState, PageHeader, ReadOnlyBanner, Spinner } from '../components/ui.jsx';
import { addDays, dateLabel, defaultDateFor, int, monthLabel, todayISO, weekdayLabel } from '../utils/format.js';

function MealCheck({ checked, disabled, onChange, label }) {
  return (
    <input
      type="checkbox"
      className="h-5 w-5 cursor-pointer rounded border-slate-300 disabled:cursor-not-allowed disabled:opacity-60"
      checked={checked}
      disabled={disabled}
      onChange={onChange}
      aria-label={label}
    />
  );
}

export default function Meals() {
  const { month, currentMonth, setMonth } = useMonth();
  const toast = useToast();
  const { user } = useAuth();
  const [date, setDate] = useState(() => defaultDateFor(month, currentMonth));
  const [saving, setSaving] = useState(null);

  // Keep the date inside the month chosen in the top bar.
  useEffect(() => {
    if (date.slice(0, 7) !== month) setDate(defaultDateFor(month, currentMonth));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month]);

  const changeDate = (d) => {
    if (!d) return;
    setDate(d);
    if (d.slice(0, 7) !== month) setMonth(d.slice(0, 7));
  };

  const { data, setData, loading, error, reload, refetch } = useApi(() => api.get('/meals', { params: { date } }).then((r) => r.data), [date]);

  async function toggle(row, field) {
    const next = { lunch: row.lunch, dinner: row.dinner, [field]: !row[field] };
    const delta = (next.lunch ? 1 : 0) + (next.dinner ? 1 : 0) - row.dailyMeals;
    setSaving(row.userId);
    // optimistic update, reconciled with the server's recalculated numbers right after
    setData((d) => ({
      ...d,
      dailyTotal: d.dailyTotal + delta,
      monthlyTotal: d.monthlyTotal + delta,
      users: d.users.map((u) => (u.userId === row.userId ? { ...u, ...next, dailyMeals: u.dailyMeals + delta, monthlyMeals: u.monthlyMeals + delta, overallMeals: u.overallMeals + delta } : u)),
    }));
    try {
      await api.post('/meals', { date, ...next });
      toast.success(`Saved: ${dateLabel(date)}`);
    } catch (e) {
      toast.error(parseError(e).message);
    } finally {
      await reload();
      setSaving(null);
    }
  }

  const isToday = date === todayISO();

  return (
    <>
      <PageHeader icon={UtensilsCrossed} title="Daily Meals" subtitle="Tick your own Lunch and Dinner. Changes are saved instantly and update everyone's totals." />

      <div className="card mb-5 flex flex-wrap items-center gap-3 p-3 sm:p-4">
        <div className="flex items-center gap-1.5">
          <button className="btn-secondary px-2.5" onClick={() => changeDate(addDays(date, -1))} aria-label="Previous day"><ChevronLeft className="h-4 w-4" /></button>
          <label className="sr-only" htmlFor="meal-date">Meal date</label>
          <input id="meal-date" type="date" className="input num w-auto" value={date} min="2000-01-01" max="2100-12-31" onChange={(e) => changeDate(e.target.value)} />
          <button className="btn-secondary px-2.5" onClick={() => changeDate(addDays(date, 1))} aria-label="Next day"><ChevronRight className="h-4 w-4" /></button>
        </div>
        <button className="btn-ghost" onClick={() => changeDate(todayISO())} disabled={isToday}>Today</button>
        <p className="ml-auto text-sm text-slate-500"><span className="font-semibold text-navy">{weekdayLabel(date)}</span>, {dateLabel(date)}</p>
      </div>

      {loading && !data ? <Spinner label="Loading meals…" /> : error && !data ? <ErrorState message={error} onRetry={refetch} /> : data && (
        <>
          {data.readOnly && <ReadOnlyBanner month={data.month} />}
          <div className="grid gap-5 lg:grid-cols-12">
            <section className="card overflow-hidden lg:col-span-8" aria-label="Meals for the selected day">
              {data.users.length === 0 ? <EmptyState icon={UserIcon} title="No users yet" /> : (
                <>
                  <table className="hidden w-full md:table">
                    <thead>
                      <tr>
                        <th className="th">User</th>
                        <th className="th text-center">Lunch</th>
                        <th className="th text-center">Dinner</th>
                        <th className="th text-center">Day total</th>
                        <th className="th text-center">{monthLabel(data.month, true)}</th>
                        <th className="th text-center">All time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.users.map((u) => {
                        const mine = u.userId === user.id;
                        const locked = !mine || data.readOnly || saving === u.userId;
                        return (
                          <tr key={u.userId} className={mine ? 'bg-brand-50/50' : ''}>
                            <td className="td"><span className="flex items-center gap-2.5 font-medium text-navy"><Avatar name={u.name} size="sm" highlight={mine} />{u.name}{mine && <span className="text-xs font-normal text-slate-400">(you)</span>}</span></td>
                            <td className="td text-center"><MealCheck checked={u.lunch} disabled={locked} onChange={() => toggle(u, 'lunch')} label={`${u.name} lunch`} /></td>
                            <td className="td text-center"><MealCheck checked={u.dinner} disabled={locked} onChange={() => toggle(u, 'dinner')} label={`${u.name} dinner`} /></td>
                            <td className="td num text-center font-semibold text-navy">{u.dailyMeals}</td>
                            <td className="td num text-center">{int(u.monthlyMeals)}</td>
                            <td className="td num text-center text-slate-500">{int(u.overallMeals)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>

                  <ul className="divide-y divide-slate-100 md:hidden">
                    {data.users.map((u) => {
                      const mine = u.userId === user.id;
                      const locked = !mine || data.readOnly || saving === u.userId;
                      return (
                        <li key={u.userId} className={`p-4 ${mine ? 'bg-brand-50/50' : ''}`}>
                          <div className="flex items-center justify-between">
                            <span className="flex items-center gap-2.5 font-medium text-navy"><Avatar name={u.name} size="sm" highlight={mine} />{u.name}{mine && <span className="text-xs font-normal text-slate-400">(you)</span>}</span>
                            <span className="num text-sm text-slate-500">Day total <strong className="text-navy">{u.dailyMeals}</strong></span>
                          </div>
                          <div className="mt-3 grid grid-cols-2 gap-2">
                            {['lunch', 'dinner'].map((f) => (
                              <label key={f} className={`flex min-h-[44px] items-center gap-2.5 rounded-xl border px-3 text-sm font-medium capitalize ${u[f] ? 'border-brand-600 bg-white text-brand-800' : 'border-slate-200 text-slate-600'} ${locked ? 'opacity-70' : ''}`}>
                                <MealCheck checked={u[f]} disabled={locked} onChange={() => toggle(u, f)} label={`${u.name} ${f}`} />
                                {f}
                              </label>
                            ))}
                          </div>
                          <p className="num mt-2 text-xs text-slate-500">{monthLabel(data.month, true)}: {int(u.monthlyMeals)} meals · All time: {int(u.overallMeals)}</p>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </section>

            <div className="grid gap-4 sm:grid-cols-2 lg:col-span-4 lg:grid-cols-1 lg:content-start">
              <div className="card flex items-center justify-between bg-brand-50 p-5">
                <div><p className="text-sm font-semibold text-brand-800">Daily total</p><p className="num mt-1 text-4xl font-bold text-navy">{int(data.dailyTotal)}</p><p className="text-sm text-slate-500">meals on {dateLabel(data.date)}</p></div>
                <UtensilsCrossed className="h-10 w-10 text-brand-600" aria-hidden />
              </div>
              <div className="card flex items-center justify-between bg-indigo-50/70 p-5">
                <div><p className="text-sm font-semibold text-indigo-800">Monthly total</p><p className="num mt-1 text-4xl font-bold text-navy">{int(data.monthlyTotal)}</p><p className="text-sm text-slate-500">meals in {monthLabel(data.month)}</p></div>
                <CalendarDays className="h-10 w-10 text-indigo-500" aria-hidden />
              </div>
              <div className="card flex items-center gap-3 p-4 text-sm text-slate-600 sm:col-span-2 lg:col-span-1">
                <CalendarCheck className="h-5 w-5 shrink-0 text-brand-700" aria-hidden />
                <p>Each user can change only their own meals. A day counts 0, 1 or 2 meals.</p>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
