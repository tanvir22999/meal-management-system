// MealCalculationService - the ONE place where financial rules from SRS 3.1 live.
//
//   1. User Total Meals     = SUM(lunch + dinner) for the user in month M
//   2. System Total Meals   = SUM(all users' meals in M)
//   3. System Total Expenses= SUM(expense amounts in M)
//   4. Meal Rate            = total meals > 0 ? expenses / meals : 0.00
//   5. User Meal Cost       = user meals x meal rate
//   6. User Balance         = user total paid - user meal cost
//   7. Status               = balance > 0 RECEIVABLE | < 0 PAYABLE | = 0 SETTLED
//
// Rounding rule (applied consistently): the meal rate is rounded half-up to 4 decimals
// (matches DECIMAL(10,4)), and each meal cost is rounded half-up to 2 decimals (cents).
// All arithmetic uses BigInt integers - there is no floating point anywhere.

import { pool } from '../config/db.js';
import { divRound, decimalToUnits, unitsToDecimal, centsToDecimal } from '../utils/money.js';
import { monthRange } from '../utils/dates.js';

export const STATUS = Object.freeze({ PAYABLE: 'PAYABLE', RECEIVABLE: 'RECEIVABLE', SETTLED: 'SETTLED' });

/** Meal rate in 1/10000 currency units. Zero meals => 0 (SRS 2.4, no NaN / no crash). */
export function computeRateUnits(totalExpensesCents, totalMeals) {
  const meals = BigInt(totalMeals);
  if (meals <= 0n) return 0n;
  return divRound(BigInt(totalExpensesCents) * 100n, meals); // cents*100 = 1e-4 units
}

/** Meal cost in cents = meals x rate (rate in 1e-4 units), rounded half-up. */
export function computeMealCostCents(userMeals, rateUnits) {
  return divRound(BigInt(userMeals) * BigInt(rateUnits), 100n);
}

export const computeBalanceCents = (paidCents, mealCostCents) => BigInt(paidCents) - BigInt(mealCostCents);

export function settlementStatus(balanceCents) {
  const b = BigInt(balanceCents);
  if (b > 0n) return STATUS.RECEIVABLE;
  if (b < 0n) return STATUS.PAYABLE;
  return STATUS.SETTLED;
}

/**
 * Build the full month ledger from per-user raw sums.
 * rows: [{ userId, name, lunch, dinner, expensesCents, paidCents }]
 */
export function buildLedger({ month, status, rows }) {
  const totalLunch = rows.reduce((s, r) => s + r.lunch, 0);
  const totalDinner = rows.reduce((s, r) => s + r.dinner, 0);
  const totalMeals = totalLunch + totalDinner;
  const totalExpenses = rows.reduce((s, r) => s + r.expensesCents, 0n);
  const totalPayments = rows.reduce((s, r) => s + r.paidCents, 0n);
  const rateUnits = computeRateUnits(totalExpenses, totalMeals);

  let totalPayable = 0n;
  let totalReceivable = 0n;
  let payableCount = 0;
  let receivableCount = 0;
  let settledCount = 0;

  const users = rows.map((r) => {
    const meals = r.lunch + r.dinner;
    const mealCost = computeMealCostCents(meals, rateUnits);
    const balance = computeBalanceCents(r.paidCents, mealCost);
    const st = settlementStatus(balance);
    if (st === STATUS.PAYABLE) {
      payableCount += 1;
      totalPayable += -balance;
    } else if (st === STATUS.RECEIVABLE) {
      receivableCount += 1;
      totalReceivable += balance;
    } else settledCount += 1;
    return {
      userId: r.userId,
      name: r.name,
      lunch: r.lunch,
      dinner: r.dinner,
      meals,
      expenses: centsToDecimal(r.expensesCents),
      paid: centsToDecimal(r.paidCents),
      mealCost: centsToDecimal(mealCost),
      balance: centsToDecimal(balance),
      status: st,
    };
  });

  return finalizeLedger({
    month,
    status,
    totals: {
      users: users.length,
      lunch: totalLunch,
      dinner: totalDinner,
      meals: totalMeals,
      expenses: centsToDecimal(totalExpenses),
      payments: centsToDecimal(totalPayments),
      mealRate: unitsToDecimal(rateUnits, 4),
      totalPayable: centsToDecimal(totalPayable),
      totalReceivable: centsToDecimal(totalReceivable),
      payableCount,
      receivableCount,
      settledCount,
    },
    users,
  });
}

/** Adds derived highlights (highest individual expense) - shared by live and snapshot ledgers. */
export function finalizeLedger({ month, status, totals, users }) {
  let max = 0n;
  for (const u of users) {
    const v = decimalToUnits(u.expenses, 2);
    if (v > max) max = v;
  }
  const highestExpense =
    max > 0n
      ? {
          amount: centsToDecimal(max),
          users: users
            .filter((u) => decimalToUnits(u.expenses, 2) === max)
            .map((u) => ({ userId: u.userId, name: u.name })),
        }
      : null;
  return { month, status, totals, users, highestExpense };
}

export function nextMonthStart(month) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m, 1)); // month index m == next month
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

/**
 * Compute the ledger for a month directly from meals / expenses / payments.
 * `db` may be the pool or a transaction connection (so a write and its recalculation
 * see the same consistent state - SRS Figure 4 `recalculateMonth`).
 */
export async function computeLiveLedger(db, month, status = 'open') {
  const { start, end } = monthRange(month);
  const [rows] = await db.query(
    `SELECT u.id, u.name,
       COALESCE((SELECT SUM(m.lunch)  FROM meals m    WHERE m.user_id = u.id AND m.meal_date    BETWEEN ? AND ?), 0) AS lunch,
       COALESCE((SELECT SUM(m.dinner) FROM meals m    WHERE m.user_id = u.id AND m.meal_date    BETWEEN ? AND ?), 0) AS dinner,
       COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.user_id = u.id AND e.expense_date BETWEEN ? AND ?), 0) AS expenses,
       COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.user_id = u.id AND p.payment_date BETWEEN ? AND ?), 0) AS paid
     FROM users u
     WHERE u.created_at < ?
     ORDER BY u.name ASC, u.id ASC`,
    [start, end, start, end, start, end, start, end, nextMonthStart(month)]
  );
  return buildLedger({
    month,
    status,
    rows: rows.map((r) => ({
      userId: r.id,
      name: r.name,
      lunch: Number(r.lunch),
      dinner: Number(r.dinner),
      expensesCents: decimalToUnits(r.expenses, 2),
      paidCents: decimalToUnits(r.paid, 2),
    })),
  });
}

/** SRS `recalculateMonth(YYYY-MM)`: fresh rate, meal costs and balances for the month. */
export const recalculateMonth = (db, month) => computeLiveLedger(db, month, 'open');

export const computeAllUserBalances = async (month) => (await computeLiveLedger(pool, month)).users;

/** Split a ledger's users into payable / receivable / settled lists (largest amounts first). */
export function groupUsers(ledger) {
  const bal = (u) => decimalToUnits(u.balance, 2);
  const payable = ledger.users.filter((u) => u.status === STATUS.PAYABLE).sort((a, b) => (bal(a) < bal(b) ? -1 : 1));
  const receivable = ledger.users.filter((u) => u.status === STATUS.RECEIVABLE).sort((a, b) => (bal(a) > bal(b) ? -1 : 1));
  const settled = ledger.users.filter((u) => u.status === STATUS.SETTLED);
  return { payable, receivable, settled };
}
