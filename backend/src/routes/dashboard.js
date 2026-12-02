import { Router } from 'express';
import { pool } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';
import { getLedger } from '../services/archiveService.js';
import { groupUsers } from '../services/calculationService.js';
import { mealsByDay, expensesByDay, listExpenses, expenseStats } from '../services/reportService.js';
import { parseMonthParam } from '../utils/validators.js';
import { asyncHandler } from '../utils/httpError.js';

const router = Router();
router.use(requireAuth);

// GET /api/dashboard?month=YYYY-MM  (FR-12) - the 10 live KPIs + chart/list data
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const month = parseMonthParam(req.query.month);
    const ledger = await getLedger(month);
    const [expenses, mealSeries, expenseSeries] = await Promise.all([
      listExpenses(pool, month),
      mealsByDay(pool, month),
      expensesByDay(pool, month),
    ]);
    const t = ledger.totals;
    const groups = groupUsers(ledger);

    res.json({
      month,
      status: ledger.status,
      readOnly: ledger.status !== 'open',
      kpis: {
        totalUsers: t.users,
        totalMeals: t.meals,
        totalLunch: t.lunch,
        totalDinner: t.dinner,
        totalExpenses: t.expenses,
        mealRate: t.mealRate,
        totalPayments: t.payments,
        usersToPay: t.payableCount,
        usersToReceive: t.receivableCount,
        settledUsers: t.settledCount,
        totalPayable: t.totalPayable,
        totalReceivable: t.totalReceivable,
      },
      balances: ledger.users, // individual user balances
      payableUsers: groups.payable,
      receivableUsers: groups.receivable,
      settledUsers: groups.settled,
      me: ledger.users.find((u) => u.userId === req.user.id) ?? null,
      recentExpenses: expenses.slice(0, 5),
      expenseStats: expenseStats(expenses, t.expenses),
      mealsByDay: mealSeries,
      expensesByDay: expenseSeries,
      highestExpense: ledger.highestExpense,
    });
  })
);

export default router;
