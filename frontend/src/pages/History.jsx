import { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, CalendarClock, Lock, Moon, Receipt, Sun, TrendingUp, UtensilsCrossed, Wallet } from 'lucide-react';
import api from '../api/client.js';
import { useApi } from '../hooks/useApi.js';
import { useMonth } from '../context/MonthContext.jsx';
import MonthPicker from '../components/MonthPicker.jsx';
import { Avatar, EmptyState, ErrorState, PageHeader, Spinner, StatCard, StatusBadge } from '../components/ui.jsx';
import { dateLabel, int, money, monthLabel, rate, signedMoney } from '../utils/format.js';

const balanceColor = (b) => (Number(b) > 0 ? 'text-receivable' : Number(b) < 0 ? 'text-payable' : 'text-slate-500');

function RecordTable({ title, icon: Icon, rows, columns, empty }) {
  return (
    <section className="card overflow-hidden">
      <h2 className="flex items-center gap-2 px-5 py-4 text-base font-semibold"><Icon className="h-4 w-4 text-brand-700" aria-hidden />{title}</h2>
      {rows.length ? (
        <div className="max-h-96 overflow-auto">
          <table className="w-full">
            <thead className="sticky top-0"><tr>{columns.map((c) => <th key={c.key} className={`th ${c.right ? 'text-right' : ''} ${c.hideMobile ? 'hidden sm:table-cell' : ''}`}>{c.label}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id}>{columns.map((c) => <td key={c.key} className={`td ${c.right ? 'num text-right font-semibold text-navy' : ''} ${c.hideMobile ? 'hidden sm:table-cell' : ''}`}>{c.render(r)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <EmptyState icon={Icon} title={empty} />}
    </section>
  );
}

export default function History() {
  const { periods, currentMonth, ready } = useMonth();
  const [selected, setSelected] = useState(null);

  // Default to the most recent closed month; fall back to the current one.
  useEffect(() => {
    if (!ready || selected) return;
    const lastClosed = periods.find((p) => p.closed);
    setSelected(lastClosed ? lastClosed.month : currentMonth);
  }, [ready, periods, currentMonth, selected]);

  const options = [...new Set([currentMonth, ...periods.map((p) => p.month)].filter(Boolean))].sort().reverse();
  const { data, loading, error, refetch } = useApi(() => api.get(`/history/months/${selected}`).then((r) => r.data), [selected], { enabled: Boolean(selected) });

  return (
    <>
      <PageHeader icon={CalendarClock} title="Monthly History" subtitle="Closed months are preserved exactly as they were settled">
        {selected && <MonthPicker value={selected} options={options} onChange={setSelected} label="History month (YYYY-MM)" />}
      </PageHeader>

      {!selected || (loading && !data) ? <Spinner label="Loading month…" /> : error && !data ? <ErrorState message={error} onRetry={refetch} /> : data && (
        <>
          {data.readOnly ? (
            <div className="mb-5 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <p><strong className="font-semibold">{monthLabel(data.month)}</strong> is archived in read-only mode. Its meal rate and closing balances are a stored snapshot and never change.</p>
            </div>
          ) : (
            <div className="mb-5 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-900">
              <strong className="font-semibold">{monthLabel(data.month)}</strong> is the current billing month, so these figures are still live. They are archived automatically once the month ends.
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard icon={UtensilsCrossed} label="Total meals" value={int(data.ledger.totals.meals)} />
            <StatCard icon={Sun} label="Lunch" value={int(data.ledger.totals.lunch)} tone="brand" />
            <StatCard icon={Moon} label="Dinner" value={int(data.ledger.totals.dinner)} tone="indigo" />
            <StatCard icon={Receipt} label="Total expenses" value={money(data.ledger.totals.expenses)} tone="red" />
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard icon={TrendingUp} label="Meal rate" value={rate(data.ledger.totals.mealRate)} hint="per meal" />
            <StatCard icon={Wallet} label="Monthly payments" value={money(data.ledger.totals.payments)} tone="indigo" />
            <StatCard icon={ArrowUpRight} label="Closing payable" value={money(data.ledger.totals.totalPayable)} hint={`${int(data.ledger.totals.payableCount)} users`} tone="red" />
            <StatCard icon={ArrowDownLeft} label="Closing receivable" value={money(data.ledger.totals.totalReceivable)} hint={`${int(data.ledger.totals.receivableCount)} users`} tone="green" />
          </div>

          <section className="card mt-4 overflow-hidden" aria-labelledby="closing">
            <h2 id="closing" className="px-5 py-4 text-base font-semibold">Individual meal costs and closing balances</h2>
            {data.ledger.users.length === 0 ? <EmptyState icon={CalendarClock} title="No users in this month" /> : (
              <>
                <ul className="space-y-3 px-4 pb-4 md:hidden">
                  {data.ledger.users.map((u) => (
                    <li key={u.userId} className="rounded-xl border border-slate-100 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <span className="flex min-w-0 items-center gap-2 font-semibold text-navy"><Avatar name={u.name} size="sm" /><span className="truncate">{u.name}</span></span>
                        <StatusBadge status={u.status} />
                      </div>
                      <dl className="num mt-3 grid grid-cols-2 gap-2 text-sm">
                        <div><dt className="text-xs text-slate-500">Meals (L + D)</dt><dd className="font-medium text-navy">{int(u.meals)} ({int(u.lunch)} + {int(u.dinner)})</dd></div>
                        <div><dt className="text-xs text-slate-500">Meal cost</dt><dd className="font-medium text-navy">{money(u.mealCost)}</dd></div>
                        <div><dt className="text-xs text-slate-500">Paid</dt><dd className="font-medium text-navy">{money(u.paid)}</dd></div>
                        <div><dt className="text-xs text-slate-500">Closing balance</dt><dd className={`font-bold ${balanceColor(u.balance)}`}>{signedMoney(u.balance)}</dd></div>
                      </dl>
                    </li>
                  ))}
                </ul>
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full min-w-[720px]">
                    <thead><tr><th className="th">User</th><th className="th text-right">Lunch</th><th className="th text-right">Dinner</th><th className="th text-right">Meals</th><th className="th text-right">Expenses</th><th className="th text-right">Paid</th><th className="th text-right">Meal cost</th><th className="th text-right">Closing balance</th><th className="th">Status</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.ledger.users.map((u) => (
                        <tr key={u.userId} className="hover:bg-slate-50/70">
                          <td className="td font-medium text-navy"><span className="flex items-center gap-2"><Avatar name={u.name} size="sm" />{u.name}</span></td>
                          <td className="td num text-right">{int(u.lunch)}</td>
                          <td className="td num text-right">{int(u.dinner)}</td>
                          <td className="td num text-right font-semibold text-navy">{int(u.meals)}</td>
                          <td className="td num text-right">{money(u.expenses)}</td>
                          <td className="td num text-right">{money(u.paid)}</td>
                          <td className="td num text-right">{money(u.mealCost)}</td>
                          <td className={`td num text-right font-semibold ${balanceColor(u.balance)}`}>{signedMoney(u.balance)}</td>
                          <td className="td"><StatusBadge status={u.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <RecordTable
              title="Expenses"
              icon={Receipt}
              rows={data.expenses}
              empty="No expenses in this month"
              columns={[
                { key: 'd', label: 'Date', render: (r) => <span className="whitespace-nowrap text-slate-500">{dateLabel(r.date)}</span> },
                { key: 'desc', label: 'Description', render: (r) => <><span className="text-navy">{r.description}</span><span className="block text-xs text-slate-500 sm:hidden">{r.userName}</span></> },
                { key: 'by', label: 'By', hideMobile: true, render: (r) => r.userName },
                { key: 'a', label: 'Amount', right: true, render: (r) => money(r.amount) },
              ]}
            />
            <RecordTable
              title="Payments"
              icon={Wallet}
              rows={data.payments}
              empty="No payments in this month"
              columns={[
                { key: 'd', label: 'Date', render: (r) => <span className="whitespace-nowrap text-slate-500">{dateLabel(r.date)}</span> },
                { key: 'by', label: 'Paid by', render: (r) => <span className="text-navy">{r.userName}</span> },
                { key: 'a', label: 'Amount', right: true, render: (r) => money(r.amount) },
              ]}
            />
          </div>

          <section className="card mt-4 overflow-hidden" aria-labelledby="all-months">
            <h2 id="all-months" className="px-5 py-4 text-base font-semibold">All billing periods</h2>
            <div className="overflow-x-auto">
              <table className="w-full ">
                <thead><tr><th className="th">Month</th><th className="th hidden text-right sm:table-cell">Meals</th><th className="th text-right">Expenses</th><th className="th hidden text-right sm:table-cell">Meal rate</th><th className="th hidden text-right sm:table-cell">Payments</th><th className="th">State</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {periods.map((p) => (
                    <tr key={p.month} className={`cursor-pointer hover:bg-slate-50/70 ${p.month === selected ? 'bg-brand-50/40' : ''}`} onClick={() => setSelected(p.month)}>
                      <td className="td font-medium text-navy"><button className="num text-left hover:underline" onClick={() => setSelected(p.month)}>{monthLabel(p.month)}</button></td>
                      <td className="td num hidden text-right sm:table-cell">{int(p.totalMeals)}</td>
                      <td className="td num text-right">{money(p.totalExpenses)}</td>
                      <td className="td num hidden text-right sm:table-cell">{rate(p.mealRate)}</td>
                      <td className="td num hidden text-right sm:table-cell">{money(p.totalPayments)}</td>
                      <td className="td">{p.closed ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800"><Lock className="h-3 w-3" aria-hidden />Archived</span> : <span className="text-xs font-semibold text-brand-700">Current</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}
