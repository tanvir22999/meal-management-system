import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ShieldCheck, Users, UserCheck, UserX, UtensilsCrossed, Receipt, Wallet, TrendingUp, TrendingDown, ChartColumn } from 'lucide-react';
import api from '../../api/client.js';
import { useApi } from '../../hooks/useApi.js';
import { useMonth } from '../../context/MonthContext.jsx';
import { ErrorState, PageHeader, ReadOnlyBanner, StatCard, EmptyState } from '../../components/ui.jsx';
import { CardsSkeleton, ChartSkeleton } from '../../components/Skeleton.jsx';
import { int, money, monthLabel } from '../../utils/format.js';

const TEAL = '#0F766E';
const NAVY = '#0F172A';
const AXIS = { fontSize: 12, fill: '#64748B' };
const n = (v) => Number(v ?? 0);

function ChartCard({ title, subtitle, empty, children }) {
  return (
    <section className="card p-5" aria-label={title}>
      <h2 className="text-base font-semibold">{title}</h2>
      {subtitle && <p className="mb-3 text-xs text-slate-500">{subtitle}</p>}
      <div className="mt-3 h-60">{empty ? <EmptyState icon={ChartColumn} title="No data yet" hint="Nothing has been recorded for this period." /> : children}</div>
    </section>
  );
}

const tip = (fmt = money) => <Tooltip formatter={(v) => fmt(v)} cursor={{ fill: 'rgba(15,118,110,0.06)' }} contentStyle={{ borderRadius: 12, border: '1px solid #E2E8F0', fontSize: 12 }} />;

/** Merge the expense and payment day series so both can share one x axis. */
function mergeDays(expenses = [], payments = []) {
  const map = new Map();
  for (const e of expenses) map.set(e.date, { day: e.date.slice(8), expenses: n(e.amount), payments: 0 });
  for (const p of payments) map.set(p.date, { ...(map.get(p.date) || { day: p.date.slice(8), expenses: 0 }), payments: n(p.amount) });
  return [...map.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, v]) => v);
}

export default function AdminDashboard() {
  const { month } = useMonth();
  const { data, loading, error, refetch } = useApi(() => api.get('/admin/dashboard', { params: { month } }).then((r) => r.data), [month]);

  if (error) return <ErrorState message={error} onRetry={refetch} />;

  const k = data?.kpis;
  const c = data?.charts;
  const days = c ? mergeDays(c.expensesByDay, c.paymentsByDay) : [];
  const trend = c?.monthlyTrend.map((m) => ({ label: monthLabel(m.month, true), expenses: n(m.expenses), payments: n(m.payments) })) ?? [];
  const meals = c ? [{ name: 'Lunch', value: c.mealStats.lunch }, { name: 'Dinner', value: c.mealStats.dinner }] : [];
  const activity = c?.memberActivity.map((m) => ({ name: m.name.split(' ')[0], meals: m.meals })) ?? [];

  return (
    <>
      <PageHeader icon={ShieldCheck} title="Admin Dashboard" subtitle={`Organisation overview · ${monthLabel(month)}`} />
      {data?.readOnly && <ReadOnlyBanner month={month} />}

      {loading || !data ? (
        <div className="space-y-6">
          <CardsSkeleton />
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartSkeleton /><ChartSkeleton /><ChartSkeleton /><ChartSkeleton />
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 xl:grid-cols-4">
            <StatCard icon={Users} label="Total Members" value={int(k.totalMembers)} hint={`${int(data.members.admins)} admin${data.members.admins === 1 ? '' : 's'} included`} />
            <StatCard icon={UserCheck} tone="green" label="Active Members" value={int(k.activeMembers)} />
            <StatCard icon={UserX} tone="slate" label="Inactive Members" value={int(k.inactiveMembers)} />
            <StatCard icon={UtensilsCrossed} tone="indigo" label="Total Meals" value={int(k.totalMeals)} hint={`${int(k.allTimeMeals)} all time`} />
            <StatCard icon={Receipt} tone="red" label="Monthly Expenses" value={money(k.monthlyExpenses)} hint={`Meal rate ${money(k.mealRate)}`} />
            <StatCard icon={Wallet} label="Monthly Payments" value={money(k.monthlyPayments)} />
            <StatCard icon={TrendingUp} tone="green" label="Total Receivable" value={money(k.totalReceivable)} hint="Owed back to members" />
            <StatCard icon={TrendingDown} tone="red" label="Total Payable" value={money(k.totalPayable)} hint="Still to be paid in" />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard title="Expenses vs payments by month" subtitle="Last 6 months" empty={!trend.length}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trend} margin={{ left: -12, right: 4 }}>
                  <CartesianGrid vertical={false} stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} />
                  <YAxis tick={AXIS} tickLine={false} axisLine={false} />
                  {tip()}<Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="expenses" name="Expenses" fill={NAVY} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="payments" name="Payments" fill={TEAL} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title="Daily expenses and payments" subtitle={monthLabel(month)} empty={!days.length}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={days} margin={{ left: -12, right: 4 }}>
                  <CartesianGrid vertical={false} stroke="#E2E8F0" />
                  <XAxis dataKey="day" tick={AXIS} tickLine={false} axisLine={false} />
                  <YAxis tick={AXIS} tickLine={false} axisLine={false} />
                  {tip()}<Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="expenses" name="Expenses" fill={NAVY} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="payments" name="Payments" fill={TEAL} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title="Meal statistics" subtitle="Lunch vs dinner" empty={!c.mealStats.meals}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={meals} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2} isAnimationActive={false}>
                    <Cell fill={TEAL} /><Cell fill={NAVY} />
                  </Pie>
                  <Tooltip formatter={(v) => `${v} meals`} contentStyle={{ borderRadius: 12, border: '1px solid #E2E8F0', fontSize: 12 }} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} formatter={(name) => `${name}: ${name === 'Lunch' ? c.mealStats.lunch : c.mealStats.dinner}`} />
                </PieChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title="Member activity" subtitle="Meals per member" empty={!activity.some((a) => a.meals)}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={activity} layout="vertical" margin={{ left: 8, right: 16 }}>
                  <CartesianGrid horizontal={false} stroke="#E2E8F0" />
                  <XAxis type="number" tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
                  <YAxis type="category" dataKey="name" tick={AXIS} tickLine={false} axisLine={false} width={64} />
                  {tip((v) => `${v} meals`)}
                  <Bar dataKey="meals" name="Meals" fill={TEAL} radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>
        </div>
      )}
    </>
  );
}
