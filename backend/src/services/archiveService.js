// Immutable monthly snapshots (SRS FR-11 / UC-06).
//
// The first time a finished month is requested (or on server start / history listing),
// its exact meal rate and per-user closing balances are frozen into monthly_snapshots +
// snapshot_balances. Writes to any month before the current one are rejected by the API,
// and history/dashboard/overview for past months read the frozen snapshot - so historical
// numbers can never change when current-month records are updated.

import { pool, withTransaction } from '../config/db.js';
import { currentMonth } from '../utils/dates.js';
import { computeLiveLedger, finalizeLedger, STATUS } from './calculationService.js';
import { badRequest } from '../utils/httpError.js';

async function monthHasData(db, month) {
  const like = `${month}-%`;
  const [rows] = await db.query(
    `SELECT 1 AS found FROM meals WHERE meal_date LIKE ?
     UNION ALL SELECT 1 FROM expenses WHERE expense_date LIKE ?
     UNION ALL SELECT 1 FROM payments WHERE payment_date LIKE ? LIMIT 1`,
    [like, like, like]
  );
  return rows.length > 0;
}

export async function readSnapshot(db, month) {
  const [heads] = await db.query('SELECT * FROM monthly_snapshots WHERE month_key = ?', [month]);
  if (!heads.length) return null;
  const h = heads[0];
  const [rows] = await db.query(
    'SELECT * FROM snapshot_balances WHERE month_key = ? ORDER BY user_name ASC, user_id ASC',
    [month]
  );
  const users = rows.map((r) => ({
    userId: r.user_id,
    name: r.user_name,
    lunch: r.total_lunch,
    dinner: r.total_dinner,
    meals: r.total_meals,
    expenses: r.total_expenses,
    paid: r.total_paid,
    mealCost: r.meal_cost,
    balance: r.balance,
    status: r.status,
  }));
  const ledger = finalizeLedger({
    month,
    status: 'archived',
    totals: {
      users: h.total_users,
      lunch: h.total_lunch,
      dinner: h.total_dinner,
      meals: h.total_meals,
      expenses: h.total_expenses,
      payments: h.total_payments,
      mealRate: h.meal_rate,
      totalPayable: h.total_payable,
      totalReceivable: h.total_receivable,
      payableCount: users.filter((u) => u.status === STATUS.PAYABLE).length,
      receivableCount: users.filter((u) => u.status === STATUS.RECEIVABLE).length,
      settledCount: users.filter((u) => u.status === STATUS.SETTLED).length,
    },
    users,
  });
  ledger.archivedAt = h.archived_at;
  return ledger;
}

/** Freeze a finished month. Safe to call repeatedly / concurrently (first writer wins). */
export async function createSnapshot(month) {
  await withTransaction(async (conn) => {
    const [existing] = await conn.query('SELECT 1 FROM monthly_snapshots WHERE month_key = ? FOR UPDATE', [month]);
    if (existing.length) return;
    const ledger = await computeLiveLedger(conn, month, 'archived');
    const t = ledger.totals;
    const [res] = await conn.query(
      `INSERT IGNORE INTO monthly_snapshots
        (month_key, total_users, total_lunch, total_dinner, total_meals, total_expenses,
         total_payments, meal_rate, total_payable, total_receivable)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [month, t.users, t.lunch, t.dinner, t.meals, t.expenses, t.payments, t.mealRate, t.totalPayable, t.totalReceivable]
    );
    if (res.affectedRows === 0) return;
    for (const u of ledger.users) {
      await conn.query(
        `INSERT INTO snapshot_balances
          (month_key, user_id, user_name, total_lunch, total_dinner, total_meals,
           total_expenses, total_paid, meal_cost, balance, status)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        [month, u.userId, u.name, u.lunch, u.dinner, u.meals, u.expenses, u.paid, u.mealCost, u.balance, u.status]
      );
    }
  });
}

/**
 * The ledger for any month <= current month.
 *  - current month  -> computed live from the records
 *  - finished month -> frozen snapshot (created on first access if the month has data)
 */
export async function getLedger(month) {
  const now = currentMonth();
  if (month > now) throw badRequest('Future months are not available.');
  if (month === now) return computeLiveLedger(pool, month, 'open');

  let snap = await readSnapshot(pool, month);
  if (snap) return snap;
  if (await monthHasData(pool, month)) {
    await createSnapshot(month);
    snap = await readSnapshot(pool, month);
    if (snap) return snap;
  }
  // Past month with no records: nothing to preserve - return an empty (zero) ledger.
  return computeLiveLedger(pool, month, 'archived');
}

/** Snapshot every finished month that has data but no snapshot yet. */
export async function archiveAllPastMonths() {
  const now = currentMonth();
  const [rows] = await pool.query(
    `SELECT DISTINCT ym AS month_key FROM (
        SELECT DATE_FORMAT(meal_date, '%Y-%m') AS ym FROM meals
        UNION
        SELECT DATE_FORMAT(expense_date, '%Y-%m') FROM expenses
        UNION
        SELECT DATE_FORMAT(payment_date, '%Y-%m') FROM payments
     ) t
     WHERE ym COLLATE utf8mb4_unicode_ci < ?
       AND ym COLLATE utf8mb4_unicode_ci NOT IN (
         SELECT month_key COLLATE utf8mb4_unicode_ci
         FROM monthly_snapshots
       )`,
    [now]
  );
  for (const r of rows) await createSnapshot(r.month_key);
  return rows.map((r) => r.month_key);
}

/** Summaries used by GET /api/history/months. */
export async function listMonthSummaries() {
  await archiveAllPastMonths();
  const now = currentMonth();
  const [snaps] = await pool.query('SELECT * FROM monthly_snapshots ORDER BY month_key DESC');
  const live = await computeLiveLedger(pool, now, 'open');
  const toSummary = (t, month, status, archivedAt = null) => ({
    month,
    status,
    totalUsers: t.users,
    totalLunch: t.lunch,
    totalDinner: t.dinner,
    totalMeals: t.meals,
    totalExpenses: t.expenses,
    totalPayments: t.payments,
    mealRate: t.mealRate,
    archivedAt,
  });
  const months = [toSummary(live.totals, now, 'open')];
  for (const s of snaps) {
    if (s.month_key === now) continue;
    months.push(
      toSummary(
        {
          users: s.total_users,
          lunch: s.total_lunch,
          dinner: s.total_dinner,
          meals: s.total_meals,
          expenses: s.total_expenses,
          payments: s.total_payments,
          mealRate: s.meal_rate,
        },
        s.month_key,
        'archived',
        s.archived_at
      )
    );
  }
  return { currentMonth: now, months };
}
