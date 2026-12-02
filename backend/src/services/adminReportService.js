import { pool } from '../config/db.js';
import { currentMonth, monthRange } from '../utils/dates.js';
import { getLedger, listMonthSummaries } from './archiveService.js';
import { groupUsers } from './calculationService.js';
import { mealsByDay, listExpenses, listPayments } from './reportService.js';

export async function memberCounts() {
  const [[r]] = await pool.query(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(is_active = 1), 0) AS active,
            COALESCE(SUM(is_active = 0), 0) AS inactive,
            COALESCE(SUM(role = 'ADMIN'), 0) AS admins
       FROM users`
  );
  return { total: Number(r.total), active: Number(r.active), inactive: Number(r.inactive), admins: Number(r.admins) };
}

async function amountsByDay(table, dateCol, month) {
  const { start, end } = monthRange(month);
  const [rows] = await pool.query(
    `SELECT ${dateCol} AS date, SUM(amount) AS amount FROM ${table} WHERE ${dateCol} BETWEEN ? AND ? GROUP BY ${dateCol} ORDER BY ${dateCol}`,
    [start, end]
  );
  return rows.map((r) => ({ date: r.date, amount: r.amount }));
}

/** Last `count` months (oldest first) of expenses / payments / meals - from the immutable snapshots + live month. */
async function monthlyTrend(count = 6) {
  const { months } = await listMonthSummaries();
  return months
    .slice(0, count)
    .reverse()
    .map((m) => ({ month: m.month, status: m.status, meals: m.totalMeals, expenses: m.totalExpenses, payments: m.totalPayments, mealRate: m.mealRate }));
}

export async function adminDashboard(month) {
  const [members, ledger, expenseDays, paymentDays, trend, [[all]]] = await Promise.all([
    memberCounts(),
    getLedger(month),
    amountsByDay('expenses', 'expense_date', month),
    amountsByDay('payments', 'payment_date', month),
    monthlyTrend(6),
    pool.query('SELECT COALESCE(SUM(lunch + dinner), 0) AS meals FROM meals'),
  ]);
  const t = ledger.totals;
  return {
    month,
    status: ledger.status,
    readOnly: ledger.status !== 'open',
    members,
    kpis: {
      totalMembers: members.total,
      activeMembers: members.active,
      inactiveMembers: members.inactive,
      totalMeals: t.meals,
      allTimeMeals: Number(all.meals),
      monthlyExpenses: t.expenses,
      monthlyPayments: t.payments,
      mealRate: t.mealRate,
      totalReceivable: t.totalReceivable,
      totalPayable: t.totalPayable,
    },
    charts: {
      expensesByDay: expenseDays,
      paymentsByDay: paymentDays,
      mealStats: { lunch: t.lunch, dinner: t.dinner, meals: t.meals },
      memberActivity: ledger.users.map((u) => ({ userId: u.userId, name: u.name, meals: u.meals, expenses: u.expenses, paid: u.paid, balance: u.balance })),
      monthlyTrend: trend,
    },
  };
}

export async function overviewReport() {
  const [members, summaries, [[all]], [spenders], [eaters]] = await Promise.all([
    memberCounts(),
    listMonthSummaries(),
    pool.query(
      `SELECT (SELECT COALESCE(SUM(lunch), 0) FROM meals) AS lunch, (SELECT COALESCE(SUM(dinner), 0) FROM meals) AS dinner,
              (SELECT COALESCE(SUM(amount), 0) FROM expenses) AS expenses, (SELECT COUNT(*) FROM expenses) AS expense_entries,
              (SELECT COALESCE(SUM(amount), 0) FROM payments) AS payments, (SELECT COUNT(*) FROM payments) AS payment_entries`
    ),
    pool.query(
      `SELECT u.id AS userId, u.name, SUM(e.amount) AS total FROM expenses e JOIN users u ON u.id = e.user_id
        GROUP BY u.id, u.name ORDER BY total DESC, u.name ASC LIMIT 5`
    ),
    pool.query(
      `SELECT u.id AS userId, u.name, SUM(m.lunch + m.dinner) AS total FROM meals m JOIN users u ON u.id = m.user_id
        GROUP BY u.id, u.name HAVING total > 0 ORDER BY total DESC, u.name ASC LIMIT 5`
    ),
  ]);
  const live = await getLedger(currentMonth());
  return {
    members,
    allTime: {
      lunch: Number(all.lunch),
      dinner: Number(all.dinner),
      meals: Number(all.lunch) + Number(all.dinner),
      expenses: all.expenses,
      expenseEntries: Number(all.expense_entries),
      payments: all.payments,
      paymentEntries: Number(all.payment_entries),
    },
    currentMonth: {
      month: live.month,
      totals: live.totals,
      groups: groupUsers(live),
    },
    months: summaries.months,
    topSpenders: spenders,
    topEaters: eaters.map((r) => ({ ...r, total: Number(r.total) })),
  };
}

export async function monthlyReport(month) {
  const ledger = await getLedger(month);
  const [expenses, payments, meals] = await Promise.all([listExpenses(pool, month), listPayments(pool, month), mealsByDay(pool, month)]);
  return { ...ledger, readOnly: ledger.status !== 'open', groups: groupUsers(ledger), expenses, payments, mealsByDay: meals };
}
