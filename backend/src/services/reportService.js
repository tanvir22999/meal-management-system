// Read-only query helpers shared by dashboard, history and list endpoints.
import { monthRange } from '../utils/dates.js';
import { decimalToUnits, centsToDecimal, divRound } from '../utils/money.js';

export async function mealsByDay(db, month) {
  const { start, end } = monthRange(month);
  const [rows] = await db.query(
    `SELECT meal_date AS date, SUM(lunch) AS lunch, SUM(dinner) AS dinner
     FROM meals WHERE meal_date BETWEEN ? AND ? GROUP BY meal_date ORDER BY meal_date`,
    [start, end]
  );
  return rows.map((r) => ({ date: r.date, lunch: Number(r.lunch), dinner: Number(r.dinner), total: Number(r.lunch) + Number(r.dinner) }));
}

export async function expensesByDay(db, month) {
  const { start, end } = monthRange(month);
  const [rows] = await db.query(
    `SELECT expense_date AS date, SUM(amount) AS total
     FROM expenses WHERE expense_date BETWEEN ? AND ? GROUP BY expense_date ORDER BY expense_date`,
    [start, end]
  );
  return rows.map((r) => ({ date: r.date, total: centsToDecimal(decimalToUnits(r.total, 2)) }));
}

export async function listExpenses(db, month, limit) {
  const { start, end } = monthRange(month);
  const [rows] = await db.query(
    `SELECT e.id, e.user_id, u.name AS user_name, e.amount, e.description, e.expense_date AS date, e.created_at
     FROM expenses e JOIN users u ON u.id = e.user_id
     WHERE e.expense_date BETWEEN ? AND ?
     ORDER BY e.expense_date DESC, e.id DESC ${limit ? 'LIMIT ' + Number(limit) : ''}`,
    [start, end]
  );
  return rows.map(mapExpense);
}

export async function listPayments(db, month) {
  const { start, end } = monthRange(month);
  const [rows] = await db.query(
    `SELECT p.id, p.user_id, u.name AS user_name, p.amount, p.payment_date AS date, p.created_at
     FROM payments p JOIN users u ON u.id = p.user_id
     WHERE p.payment_date BETWEEN ? AND ?
     ORDER BY p.payment_date DESC, p.id DESC`,
    [start, end]
  );
  return rows.map(mapPayment);
}

export const mapExpense = (r) => ({
  id: r.id,
  userId: r.user_id,
  userName: r.user_name,
  amount: r.amount,
  description: r.description,
  date: r.date,
  createdAt: r.created_at,
});

export const mapPayment = (r) => ({
  id: r.id,
  userId: r.user_id,
  userName: r.user_name,
  amount: r.amount,
  date: r.date,
  createdAt: r.created_at,
});

/** Monthly expense statistics (count, total, average per entry, largest single expense). */
export function expenseStats(expenses, totalDecimal) {
  const count = expenses.length;
  if (!count) return { count: 0, total: totalDecimal, average: '0.00', largest: null };
  const total = decimalToUnits(totalDecimal, 2);
  let largest = expenses[0];
  for (const e of expenses) if (decimalToUnits(e.amount, 2) > decimalToUnits(largest.amount, 2)) largest = e;
  return {
    count,
    total: totalDecimal,
    average: centsToDecimal(divRound(total, BigInt(count))),
    largest: { amount: largest.amount, description: largest.description, userName: largest.userName, date: largest.date },
  };
}
