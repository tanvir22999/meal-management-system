import { ArrowDownLeft, ArrowUpRight, CheckCircle2, Crown, Lock, Users } from 'lucide-react';
import api from '../api/client.js';
import { useApi } from '../hooks/useApi.js';
import { useMonth } from '../context/MonthContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { Avatar, EmptyState, ErrorState, PageHeader, Spinner, StatCard, StatusBadge } from '../components/ui.jsx';
import { int, money, monthLabel, rate, signedMoney } from '../utils/format.js';

const balanceColor = (b) => (Number(b) > 0 ? 'text-receivable' : Number(b) < 0 ? 'text-payable' : 'text-slate-500');

/** Mobile layout: one card per person so no column is ever clipped at 360px. */
function UserCard({ u, isMe }) {
  return (
    <li className={`rounded-xl border p-4 ${isMe ? 'border-brand-200 bg-brand-50/40' : 'border-slate-100'}`}>
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2 font-semibold text-navy">
          <Avatar name={u.name} size="sm" highlight={isMe} />
          <span className="truncate">{u.name}{isMe && <span className="font-normal text-slate-400"> (you)</span>}</span>
        </span>
        <StatusBadge status={u.status} />
      </div>
      <dl className="num mt-3 grid grid-cols-3 gap-x-3 gap-y-2 text-sm">
        <div><dt className="text-xs text-slate-500">Lunch</dt><dd className="font-medium text-navy">{int(u.lunch)}</dd></div>
        <div><dt className="text-xs text-slate-500">Dinner</dt><dd className="font-medium text-navy">{int(u.dinner)}</dd></div>
        <div><dt className="text-xs text-slate-500">Total meals</dt><dd className="font-medium text-navy">{int(u.meals)}</dd></div>
        <div><dt className="text-xs text-slate-500">Expenses</dt><dd className="font-medium text-navy">{money(u.expenses)}</dd></div>
        <div><dt className="text-xs text-slate-500">Paid</dt><dd className="font-medium text-navy">{money(u.paid)}</dd></div>
        <div><dt className="text-xs text-slate-500">Meal cost</dt><dd className="font-medium text-navy">{money(u.mealCost)}</dd></div>
      </dl>
      <p className={`num mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-sm font-bold ${balanceColor(u.balance)}`}>
        <span className="font-medium text-slate-500">Balance</span>
        {signedMoney(u.balance)}
      </p>
    </li>
  );
}

function SettlementColumn({ title, icon: Icon, tone, people, empty, showAmount = true }) {
  const color = tone === 'red' ? 'text-payable' : tone === 'green' ? 'text-receivable' : 'text-slate-500';
  return (
    <section className="card p-5">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy">
        <Icon className={`h-4 w-4 ${color}`} aria-hidden />
        {title}
        <span className="num font-normal text-slate-400">({people.length})</span>
      </h2>
      {people.length ? (
        <ul className="divide-y divide-slate-100">
          {people.map((p) => (
            <li key={p.userId} className="flex items-center justify-between gap-3 py-2">
              <span className="flex min-w-0 items-center gap-2 text-sm text-navy"><Avatar name={p.name} size="sm" /><span className="truncate">{p.name}</span></span>
              {showAmount && <span className={`num text-sm font-semibold ${color}`}>{money(String(p.balance).replace('-', ''))}</span>}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-500">{empty}</p>}
    </section>
  );
}

export default function AllUsers() {
  const { month } = useMonth();
  const { user } = useAuth();
  const { data, loading, error, refetch } = useApi(() => api.get('/users/overview', { params: { month } }).then((r) => r.data), [month]);

  if (loading && !data) return <Spinner label="Loading all users…" />;
  if (error && !data) return <ErrorState message={error} onRetry={refetch} />;
  if (!data) return null;

  const t = data.totals;
  const top = data.highestExpense && Number(data.highestExpense.amount) > 0 ? data.highestExpense : null;
  const owed = (p) => money(String(p.balance).replace('-', ''));
  const topSpenders = data.users.filter((u) => Number(u.expenses) > 0).sort((a, b) => Number(b.expenses) - Number(a.expenses));

  return (
    <>
      <PageHeader icon={Users} title="All Users Overview" subtitle={`${monthLabel(month)} · meal rate ${rate(t.mealRate)} per meal`}>
        {data.readOnly && <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-200"><Lock className="h-3 w-3" aria-hidden />Closed month · read-only</span>}
      </PageHeader>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={ArrowUpRight} label="Need to pay" value={int(t.payableCount)} hint={`${money(t.totalPayable)} owed`} tone="red" />
        <StatCard icon={ArrowDownLeft} label="Will receive" value={int(t.receivableCount)} hint={`${money(t.totalReceivable)} due`} tone="green" />
        <StatCard icon={CheckCircle2} label="Settled" value={int(t.settledCount)} tone="slate" />
        <StatCard icon={Crown} label="Highest expenses" value={top ? top.users.map((u) => u.name).join(', ') : '—'} hint={top ? money(top.amount) : 'No expenses yet'} tone="brand" />
      </div>

      <section className="card mt-4 overflow-hidden" aria-labelledby="cmp">
        <h2 id="cmp" className="px-5 py-4 text-base font-semibold">Financial comparison</h2>
        {data.users.length === 0 ? (
          <EmptyState icon={Users} title="No users in this month" />
        ) : (
          <>
            <ul className="space-y-3 px-4 pb-4 md:hidden">
              {data.users.map((u) => <UserCard key={u.userId} u={u} isMe={u.userId === user.id} />)}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[820px]">
                <thead>
                  <tr>
                    <th className="th">User name</th>
                    <th className="th text-right">Total lunch</th>
                    <th className="th text-right">Total dinner</th>
                    <th className="th text-right">Total meals</th>
                    <th className="th text-right">Total expenses</th>
                    <th className="th text-right">Total paid</th>
                    <th className="th text-right">Meal cost</th>
                    <th className="th text-right">Balance</th>
                    <th className="th">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.users.map((u) => {
                    const isMe = u.userId === user.id;
                    return (
                      <tr key={u.userId} className={isMe ? 'bg-brand-50/40' : 'hover:bg-slate-50/70'}>
                        <td className="td font-medium text-navy">
                          <span className="flex items-center gap-2"><Avatar name={u.name} size="sm" highlight={isMe} />{u.name}{isMe && <span className="font-normal text-slate-400">(you)</span>}</span>
                        </td>
                        <td className="td num text-right">{int(u.lunch)}</td>
                        <td className="td num text-right">{int(u.dinner)}</td>
                        <td className="td num text-right font-semibold text-navy">{int(u.meals)}</td>
                        <td className="td num text-right">{money(u.expenses)}</td>
                        <td className="td num text-right">{money(u.paid)}</td>
                        <td className="td num text-right">{money(u.mealCost)}</td>
                        <td className={`td num text-right font-semibold ${balanceColor(u.balance)}`}>{signedMoney(u.balance)}</td>
                        <td className="td"><StatusBadge status={u.status} /></td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-navy">
                    <td className="td">Everyone</td>
                    <td className="td num text-right">{int(t.lunch)}</td>
                    <td className="td num text-right">{int(t.dinner)}</td>
                    <td className="td num text-right">{int(t.meals)}</td>
                    <td className="td num text-right">{money(t.expenses)}</td>
                    <td className="td num text-right">{money(t.payments)}</td>
                    <td className="td" colSpan={3} />
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </section>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <SettlementColumn title="Users who need to pay" icon={ArrowUpRight} tone="red" people={data.groups.payable} empty="Nobody owes anything." />
        <SettlementColumn title="Users who will receive" icon={ArrowDownLeft} tone="green" people={data.groups.receivable} empty="Nobody is owed anything." />
        <SettlementColumn title="Settled users" icon={CheckCircle2} tone="slate" people={data.groups.settled} empty="No settled users." showAmount={false} />
      </div>

      <section className="card mt-4 p-5" aria-labelledby="top-sp">
        <h2 id="top-sp" className="mb-3 flex items-center gap-2 text-base font-semibold"><Crown className="h-4 w-4 text-brand-700" aria-hidden />Highest individual expense totals</h2>
        {topSpenders.length ? (
          <ol className="space-y-2">
            {topSpenders.map((s, i) => (
              <li key={s.userId} className="flex items-center justify-between gap-3 text-sm">
                <span className="flex min-w-0 items-center gap-3"><span className="num flex h-6 w-6 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">{i + 1}</span><span className="truncate font-medium text-navy">{s.name}</span></span>
                <span className="num font-semibold text-navy">{money(s.expenses)}</span>
              </li>
            ))}
          </ol>
        ) : <p className="text-sm text-slate-500">No expenses have been recorded in this month.</p>}
      </section>
    </>
  );
}
