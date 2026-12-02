import { Receipt } from 'lucide-react';
import RecordsPage from '../components/RecordsPage.jsx';

const cfg = {
  endpoint: '/expenses',
  listKey: 'expenses',
  noun: 'Expense',
  icon: Receipt,
  title: 'Expense Management',
  subtitle: (m) => `Shared expenses for ${m}. Everyone can see them; you can edit your own.`,
  formTitle: 'Add expense',
  addLabel: 'Add expense',
  dateLabel: 'Expense date',
  withDescription: true,
  perUserTitle: 'Expenses by person',
  totalLabel: 'Total expenses',
  recordsTitle: 'Expense records',
  byLabel: 'Added by',
  emptyTitle: 'No expenses in this month',
  emptyHint: 'Add the first shared purchase using the form.',
};

export default function Expenses() {
  return <RecordsPage cfg={cfg} />;
}
