import { FileBarChart, UtensilsCrossed, Receipt, Wallet } from 'lucide-react';
import api from '../../api/client.js';
import { useApi } from '../../hooks/useApi.js';
import { useMonth } from '../../context/MonthContext.jsx';
import { EmptyState, ErrorState, PageHeader, ReadOnlyBanner, StatCard, StatusBadge } from '../../components/ui.jsx';
import { CardsSkeleton, TableSkeleton } from '../../components/Skeleton.jsx';
import { int, money, monthLabel, rate } from '../../utils/format.js';

const th = 'px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500';

function Section({ title, subtitle, children }) {
  return (
    <section className="card overflow-hidden">
      <div className="border-b border-slate-100 px-4 py-3">
        <h2 className="text-base font-semibold">{title}</h2>
        {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

export default function AdminReports() {
  const { month } = useMonth();
  const overview = useApi(() => api.get('/admin/reports/overview').then((r) => r.data), []);
  const monthly = useApi(() => api.get('/admin/reports/monthly', { params: { month } }).then((r) => r.data), [month]);

  if (overview.error) return <ErrorState message={overview.error} onRetry={overview.refetch} />;
  const o = overview.data;
  const m = monthly.data;

  return (
    <>
      <PageHeader icon={FileBarChart} title="Reports" subtitle="All-time overview and month-by-month statements" />

      <div className="space-y-6">
        {!o ? <CardsSkeleton count={4} /> : (
          <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 xl:grid-cols-4">
            <StatCard icon={UtensilsCrossed} tone="indigo" label="Meals, all time" value={int(o.allTime.meals)} hint={`${int(o.allTime.lunch)} lunch · ${int(o.allTime.dinner)} dinner`} />
            <StatCard icon={Receipt} tone="red" label="Expenses, all time" value={money(o.allTime.expenses)} hint={`${int(o.allTime.expenseEntries)} entries`} />
            <StatCard icon={Wallet} label="Payments, all time" value={money(o.allTime.payments)} hint={`${int(o.allTime.paymentEntries)} entries`} />
            <StatCard icon={FileBarChart} tone="slate" label="Billing months" value={int(o.months.length)} hint={`${int(o.members.total)} members`} />
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="Top spenders" subtitle="Total shared expenses recorded, all time">
            {!o ? <TableSkeleton rows={3} /> : o.topSpenders.length === 0 ? <EmptyState title="No expenses yet" /> : (
              <ol className="divide-y divide-slate-100">
                {o.topSpenders.map((s, i) => (
                  <li key={s.userId} className="flex items-center justify-between px-4 py-3 text-sm"><span><span className="num mr-3 text-slate-400">{i + 1}</span>{s.name}</span><span className="num font-semibold text-navy">{money(s.total)}</span></li>
                ))}
              </ol>
            )}
          </Section>
          <Section title="Most meals" subtitle="Lunch + dinner, all time">
            {!o ? <TableSkeleton rows={3} /> : o.topEaters.length === 0 ? <EmptyState title="No meals yet" /> : (
              <ol className="divide-y divide-slate-100">
                {o.topEaters.map((s, i) => (
                  <li key={s.userId} className="flex items-center justify-between px-4 py-3 text-sm"><span><span className="num mr-3 text-slate-400">{i + 1}</span>{s.name}</span><span className="num font-semibold text-navy">{int(s.total)}</span></li>
                ))}
              </ol>
            )}
          </Section>
        </div>

        <Section title="Billing months" subtitle="Finished months are frozen snapshots">
          {!o ? <TableSkeleton rows={3} /> : (
            <div className="overflow-x-auto">
              <table className="num w-full min-w-[640px] text-sm">
                <thead className="bg-slate-50"><tr><th className={th}>Month</th><th className={th}>Meals</th><th className={th}>Expenses</th><th className={th}>Payments</th><th className={th}>Meal rate</th><th className={th}>State</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {o.months.map((r) => (
                    <tr key={r.month}><td className="px-4 py-3 font-medium text-navy">{monthLabel(r.month)}</td><td className="px-4 py-3">{int(r.totalMeals)}</td><td className="px-4 py-3">{money(r.totalExpenses)}</td><td className="px-4 py-3">{money(r.totalPayments)}</td><td className="px-4 py-3">{rate(r.mealRate)}</td><td className="px-4 py-3 text-slate-500">{r.status === 'open' ? 'Open' : 'Archived'}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>

        <Section title={`Statement · ${monthLabel(month)}`} subtitle={m ? `Meal rate ${rate(m.totals.mealRate)}` : undefined}>
          {monthly.error ? <div className="p-4"><ErrorState message={monthly.error} onRetry={monthly.refetch} /></div> : !m ? <TableSkeleton /> : (
            <>
              {m.readOnly && <div className="px-4 pt-4"><ReadOnlyBanner month={month} /></div>}
              {m.users.length === 0 ? <EmptyState title="No members in this month" /> : (
                <div className="overflow-x-auto">
                  <table className="num w-full min-w-[820px] text-sm">
                    <thead className="bg-slate-50"><tr><th className={th}>Member</th><th className={th}>Lunch</th><th className={th}>Dinner</th><th className={th}>Meals</th><th className={th}>Expenses</th><th className={th}>Paid</th><th className={th}>Meal cost</th><th className={th}>Balance</th><th className={th}>Status</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {m.users.map((u) => (
                        <tr key={u.userId}><td className="px-4 py-3 font-medium text-navy">{u.name}</td><td className="px-4 py-3">{int(u.lunch)}</td><td className="px-4 py-3">{int(u.dinner)}</td><td className="px-4 py-3">{int(u.meals)}</td><td className="px-4 py-3">{money(u.expenses)}</td><td className="px-4 py-3">{money(u.paid)}</td><td className="px-4 py-3">{money(u.mealCost)}</td><td className="px-4 py-3 font-semibold">{money(String(u.balance).replace('-', ''))}</td><td className="px-4 py-3"><StatusBadge status={u.status} /></td></tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-50 font-semibold text-navy"><tr><td className="px-4 py-3">Total</td><td className="px-4 py-3">{int(m.totals.lunch)}</td><td className="px-4 py-3">{int(m.totals.dinner)}</td><td className="px-4 py-3">{int(m.totals.meals)}</td><td className="px-4 py-3">{money(m.totals.expenses)}</td><td className="px-4 py-3">{money(m.totals.payments)}</td><td className="px-4 py-3" colSpan={3} /></tr></tfoot>
                  </table>
                </div>
              )}
            </>
          )}
        </Section>
      </div>
    </>
  );
}
