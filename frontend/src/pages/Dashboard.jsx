import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowDownLeft, ArrowUpRight, LayoutDashboard, Moon, Receipt, Scale, Sun, TrendingUp, UtensilsCrossed, Users, Wallet, Lock } from 'lucide-react';
import api from '../api/client.js';
import { useApi } from '../hooks/useApi.js';
import { useMonth } from '../context/MonthContext.jsx';
import { Avatar, EmptyState, ErrorState, PageHeader, Spinner, StatCard, StatusBadge } from '../components/ui.jsx';
import { dateLabel, int, money, monthLabel, rate, signedMoney } from '../utils/format.js';

// Validated categorical pair (dataviz skill): teal = lunch, indigo = dinner.
export const LUNCH_COLOR = '#14B8A6';
export const DINNER_COLOR = '#4F46E5';

function MealDonut({ lunch, dinner }) {
  const total = lunch + dinner;
  if (!total) return <EmptyState icon={UtensilsCrossed} title="No meals recorded yet" hint="Meals appear here as soon as anyone ticks Lunch or Dinner." />;
  const data = [
    { name: 'Lunch', value: lunch, color: LUNCH_COLOR },
    { name: 'Dinner', value: dinner, color: DINNER_COLOR },
  ];
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:justify-around lg:flex-col xl:flex-row">
      <div className="relative h-44 w-44 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" innerRadius={56} outerRadius={80} paddingAngle={2} stroke="#fff" strokeWidth={2} startAngle={90} endAngle={-270}>
              {data.map((d) => <Cell key={d.name} fill={d.color} />)}
            </Pie>
            <Tooltip formatter={(v, n) => [`${v} meals`, n]} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="num text-2xl font-bold text-navy">{int(total)}</span>
          <span className="text-xs text-slate-500">meals</span>
        </div>
      </div>
      <ul className="space-y-3">
        {data.map((d) => (
          <li key={d.name} className="flex items-center gap-3">
            <span className="h-3 w-3 rounded-full" style={{ background: d.color }} aria-hidden />
            <span className="text-sm text-slate-600">{d.name}</span>
            <span className="num ml-auto text-sm font-semibold text-navy">{int(d.value)} <span className="font-normal text-slate-400">({Math.round((d.value / total) * 100)}%)</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ExpenseBars({ daily }) {
  if (!daily.length) return <EmptyState icon={Receipt} title="No expenses this month" hint="Add one on the Expenses page and the chart fills in." />;
  const data = daily.map((d) => ({ date: d.date, day: String(Number(d.date.slice(8))), total: Number(d.total) }));
  return (
    <div className="h-52 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, left: -12, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#E2E8F0" strokeDasharray="3 3" />
          <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#64748B' }} interval="preserveStartEnd" />
          <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#64748B' }} tickFormatter={(v) => (v >= 1000 ? `${v / 1000}k` : v)} width={44} />
          <Tooltip cursor={{ fill: 'rgba(15,118,110,0.06)' }} content={({ active, payload }) => active && payload?.length ? (
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lift">
              <p className="font-semibold text-navy">{dateLabel(payload[0].payload.date)}</p>
              <p className="num text-slate-600">{money(payload[0].value)}</p>
            </div>
          ) : null} />
          <Bar dataKey="total" fill="#0D9488" radius={[4, 4, 0, 0]} maxBarSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function BalanceBars({ balances, meId }) {
  if (!balances.length) return <EmptyState icon={Users} title="No users yet" />;
  const max = Math.max(1, ...balances.map((b) => Math.abs(Number(b.balance))));
  return (
    <ul className="space-y-3">
      {balances.map((b) => {
        const v = Number(b.balance);
        const pct = (Math.abs(v) / max) * 50;
        return (
          <li key={b.userId} className="grid grid-cols-[minmax(0,7rem)_1fr_auto] items-center gap-3 sm:grid-cols-[minmax(0,9rem)_1fr_7rem]">
            <span className="flex items-center gap-2 truncate text-sm font-medium text-navy">
              <Avatar name={b.name} size="sm" highlight={b.userId === meId} />
              <span className="truncate">{b.name}{b.userId === meId && <span className="text-slate-400"> (you)</span>}</span>
            </span>
            <span className="relative h-3 rounded-full bg-slate-100" role="img" aria-label={`${b.name}: ${signedMoney(b.balance)}`}>
              <span className="absolute inset-y-[-3px] left-1/2 w-px bg-slate-300" aria-hidden />
              {v !== 0 && (
                <span
                  className={`absolute inset-y-0 rounded-full ${v > 0 ? 'bg-receivable' : 'bg-payable'}`}
                  style={v > 0 ? { left: '50%', width: `${pct}%` } : { right: '50%', width: `${pct}%` }}
                />
              )}
            </span>
            <span className={`num text-right text-sm font-semibold ${v > 0 ? 'text-receivable' : v < 0 ? 'text-payable' : 'text-slate-500'}`}>{signedMoney(b.balance)}</span>
          </li>
        );
      })}
    </ul>
  );
}

function PeopleList({ title, icon: Icon, people, tone, empty }) {
  const color = tone === 'red' ? 'text-payable' : 'text-receivable';
  return (
    <div>
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-navy"><Icon className={`h-4 w-4 ${color}`} aria-hidden />{title}<span className="num font-normal text-slate-400">({people.length})</span></h3>
      {people.length ? (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100">
          {people.map((p) => (
            <li key={p.userId} className="flex items-center justify-between gap-3 px-3 py-2.5">
              <span className="flex min-w-0 items-center gap-2 text-sm text-navy"><Avatar name={p.name} size="sm" /><span className="truncate">{p.name}</span></span>
              <span className={`num text-sm font-semibold ${color}`}>{money(String(p.balance).replace('-', ''))}</span>
            </li>
          ))}
        </ul>
      ) : <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-sm text-slate-500">{empty}</p>}
    </div>
  );
}

export default function Dashboard() {
  const { month } = useMonth();
  const { data, loading, error, refetch } = useApi(() => api.get('/dashboard', { params: { month } }).then((r) => r.data), [month]);

  if (loading && !data) return <Spinner label="Loading dashboard…" />;
  if (error && !data) return <ErrorState message={error} onRetry={refetch} />;
  if (!data) return null;

  const m = data.kpis;
  const me = data.me;
  const stats = data.expenseStats;

  return (
    <>
      <PageHeader icon={LayoutDashboard} title="Dashboard" subtitle={monthLabel(month)}>
        {data.readOnly && <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-200"><Lock className="h-3 w-3" aria-hidden />Closed month · read-only</span>}
      </PageHeader>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard icon={Users} label="Total users" value={int(m.totalUsers)} />
        <StatCard icon={UtensilsCrossed} label="Total meals" value={int(m.totalMeals)} tone="brand" />
        <StatCard icon={Sun} label="Lunch" value={int(m.totalLunch)} tone="brand" />
        <StatCard icon={Moon} label="Dinner" value={int(m.totalDinner)} tone="indigo" />
        <StatCard icon={Receipt} label="Total expenses" value={money(m.totalExpenses)} tone="red" />
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={TrendingUp} label="Current meal rate" value={rate(m.mealRate)} hint="per meal" />
        <StatCard icon={Wallet} label="Total payments" value={money(m.totalPayments)} tone="indigo" />
        <StatCard icon={ArrowUpRight} label="Users who need to pay" value={int(m.usersToPay)} hint={`${money(m.totalPayable)} owed`} tone="red" />
        <StatCard icon={ArrowDownLeft} label="Users who will receive" value={int(m.usersToReceive)} hint={`${money(m.totalReceivable)} due`} tone="green" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-12">
        <section className="card p-5 lg:col-span-4" aria-labelledby="meal-stats">
          <h2 id="meal-stats" className="mb-4 text-base font-semibold">Meal statistics</h2>
          <MealDonut lunch={m.totalLunch} dinner={m.totalDinner} />
        </section>
        <section className="card p-5 lg:col-span-5" aria-labelledby="exp-over">
          <h2 id="exp-over" className="mb-4 text-base font-semibold">Expense overview <span className="text-sm font-normal text-slate-400">by day</span></h2>
          <ExpenseBars daily={data.expensesByDay} />
          {stats && stats.count > 0 && (
            <dl className="num mt-4 grid grid-cols-3 gap-3 border-t border-slate-100 pt-4 text-sm">
              <div><dt className="text-xs text-slate-500">Entries</dt><dd className="font-semibold text-navy">{int(stats.count)}</dd></div>
              <div><dt className="text-xs text-slate-500">Average</dt><dd className="font-semibold text-navy">{money(stats.average)}</dd></div>
              <div><dt className="text-xs text-slate-500">Largest</dt><dd className="font-semibold text-navy">{money(stats.largest?.amount)}</dd></div>
            </dl>
          )}
        </section>
        <section className="flex flex-col justify-between rounded-2xl bg-brand-700 p-5 text-white shadow-card lg:col-span-3" aria-labelledby="my-bal">
          <div>
            <h2 id="my-bal" className="text-base font-semibold text-white">Your balance</h2>
            {me ? (
              <>
                <p className="num mt-4 text-3xl font-bold">{signedMoney(me.balance)}</p>
                <p className="mt-1 inline-flex items-center rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold">{me.status === 'RECEIVABLE' ? 'You will receive' : me.status === 'PAYABLE' ? 'You need to pay' : 'Settled'}</p>
              </>
            ) : <p className="mt-4 text-sm text-teal-50/80">You have no records in this month.</p>}
          </div>
          {me && (
            <dl className="num mt-5 space-y-1 text-sm text-teal-50/85">
              <div className="flex justify-between"><dt>{int(me.meals)} meals</dt><dd>cost {money(me.mealCost)}</dd></div>
              <div className="flex justify-between"><dt>Paid</dt><dd>{money(me.paid)}</dd></div>
            </dl>
          )}
          <Link to="/users" className="mt-5 inline-flex items-center justify-center rounded-xl bg-white px-4 py-2 text-sm font-semibold text-brand-800 hover:bg-brand-50">View details</Link>
        </section>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-12">
        <section className="card p-5 lg:col-span-7" aria-labelledby="bal-over">
          <h2 id="bal-over" className="mb-1 text-base font-semibold">Individual balances</h2>
          <p className="mb-4 flex items-center gap-1.5 text-xs text-slate-500"><Scale className="h-3.5 w-3.5" aria-hidden />Paid minus meal cost. Green is owed to the person, red is owed by them.</p>
          <BalanceBars balances={data.balances} meId={me?.userId} />
        </section>
        <section className="card space-y-4 p-5 lg:col-span-5" aria-labelledby="settle">
          <h2 id="settle" className="text-base font-semibold">Payable and receivable</h2>
          <PeopleList title="Need to pay" icon={ArrowUpRight} people={data.payableUsers} tone="red" empty="Nobody owes anything right now." />
          <PeopleList title="Will receive" icon={ArrowDownLeft} people={data.receivableUsers} tone="green" empty="Nobody is owed anything right now." />
        </section>
      </div>

      <section className="card mt-4 overflow-hidden" aria-labelledby="recent">
        <div className="flex items-center justify-between px-5 py-4">
          <h2 id="recent" className="text-base font-semibold">Recent expenses</h2>
          <Link to="/expenses" className="text-sm font-semibold text-brand-700 hover:underline">See all</Link>
        </div>
        {data.recentExpenses.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px]">
              <thead><tr><th className="th">Date</th><th className="th">Description</th><th className="th">Added by</th><th className="th text-right">Amount</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.recentExpenses.map((e) => (
                  <tr key={e.id}>
                    <td className="td whitespace-nowrap text-slate-500">{dateLabel(e.date)}</td>
                    <td className="td text-navy">{e.description}</td>
                    <td className="td">{e.userName}</td>
                    <td className="td num text-right font-semibold text-navy">{money(e.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState icon={Receipt} title="No expenses in this month" hint="Shared purchases will be listed here." />}
      </section>
    </>
  );
}
