import { Wallet } from 'lucide-react';
import api from '../api/client.js';
import { useApi } from '../hooks/useApi.js';
import { useMonth } from '../context/MonthContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import RecordsPage from '../components/RecordsPage.jsx';
import { StatusBadge } from '../components/ui.jsx';
import { int, money, rate, signedMoney } from '../utils/format.js';

const cfg = {
  endpoint: '/payments',
  listKey: 'payments',
  noun: 'Payment',
  icon: Wallet,
  title: 'Payment Management',
  subtitle: (m) => `Deposits and payments for ${m}. Your balance updates as soon as you add one.`,
  formTitle: 'Add payment',
  addLabel: 'Add payment',
  dateLabel: 'Payment date',
  withDescription: false,
  perUserTitle: 'Total paid by person',
  totalLabel: 'Total payments',
  recordsTitle: 'Payment history',
  byLabel: 'Paid by',
  emptyTitle: 'No payments in this month',
  emptyHint: 'Record a deposit using the form and your balance will update.',
};

export default function Payments() {
  const { month } = useMonth();
  const { user } = useAuth();
  const { data, reload } = useApi(() => api.get('/users/overview', { params: { month } }).then((r) => r.data), [month]);
  const me = data?.users.find((u) => u.userId === user.id);

  const topSlot = me && (
    <section className="card mb-5 grid gap-4 p-5 sm:grid-cols-4" aria-label="Your balance this month">
      <div className="sm:col-span-1">
        <p className="text-sm text-slate-500">Your balance</p>
        <p className={`num text-2xl font-bold ${me.status === 'PAYABLE' ? 'text-payable' : me.status === 'RECEIVABLE' ? 'text-receivable' : 'text-navy'}`}>{signedMoney(me.balance)}</p>
        <div className="mt-1"><StatusBadge status={me.status} /></div>
      </div>
      <div><p className="text-sm text-slate-500">Paid so far</p><p className="num text-lg font-semibold text-navy">{money(me.paid)}</p></div>
      <div><p className="text-sm text-slate-500">Your meal cost</p><p className="num text-lg font-semibold text-navy">{money(me.mealCost)}</p><p className="num text-xs text-slate-400">{int(me.meals)} meals × {rate(data.totals.mealRate)}</p></div>
      <div><p className="text-sm text-slate-500">Meal rate</p><p className="num text-lg font-semibold text-navy">{rate(data.totals.mealRate)}</p></div>
    </section>
  );

  return <RecordsPage cfg={cfg} topSlot={topSlot} onMutated={reload} />;
}
