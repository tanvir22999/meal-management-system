import { Router } from 'express';
import { pool, withTransaction } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';
import { recalculateMonth, nextMonthStart } from '../services/calculationService.js';
import { validateMeal } from '../utils/validators.js';
import { assertOpenMonth } from '../utils/monthGuard.js';
import { isValidDate, isValidMonth, todayString, currentMonth, monthOf, monthRange } from '../utils/dates.js';
import { asyncHandler, badRequest } from '../utils/httpError.js';

const router = Router();
router.use(requireAuth);

/** Daily meal sheet for one date: every user's lunch/dinner plus daily, monthly and overall counts. */
async function dailyView(db, date) {
  const month = monthOf(date);
  const { start, end } = monthRange(month);
  const [rows] = await db.query(
    `SELECT u.id, u.name,
        COALESCE(d.lunch, 0)  AS lunch,
        COALESCE(d.dinner, 0) AS dinner,
        (SELECT COALESCE(SUM(m.lunch + m.dinner), 0) FROM meals m WHERE m.user_id = u.id AND m.meal_date BETWEEN ? AND ?) AS monthly,
        (SELECT COALESCE(SUM(m.lunch + m.dinner), 0) FROM meals m WHERE m.user_id = u.id) AS overall
     FROM users u
     LEFT JOIN meals d ON d.user_id = u.id AND d.meal_date = ?
     WHERE u.created_at < ?
     ORDER BY u.name ASC, u.id ASC`,
    [start, end, date, nextMonthStart(month)]
  );
  const users = rows.map((r) => ({
    userId: r.id,
    name: r.name,
    lunch: Number(r.lunch) === 1,
    dinner: Number(r.dinner) === 1,
    dailyMeals: Number(r.lunch) + Number(r.dinner),
    monthlyMeals: Number(r.monthly),
    overallMeals: Number(r.overall),
  }));
  const now = currentMonth();
  return {
    date,
    month,
    status: month === now ? 'open' : month < now ? 'archived' : 'future',
    readOnly: month !== now,
    users,
    dailyTotal: users.reduce((s, u) => s + u.dailyMeals, 0),
    monthlyTotal: users.reduce((s, u) => s + u.monthlyMeals, 0),
    overallTotal: users.reduce((s, u) => s + u.overallMeals, 0),
  };
}

// GET /api/meals?date=YYYY-MM-DD   -> daily sheet for that date (default: today)
// GET /api/meals?month=YYYY-MM     -> every meal record in that month (all users)
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { date, month } = req.query;
    if (month !== undefined && date === undefined) {
      if (!isValidMonth(month)) throw badRequest('month must be in YYYY-MM format.');
      const { start, end } = monthRange(month);
      const [rows] = await pool.query(
        `SELECT m.id, m.user_id, u.name AS user_name, m.meal_date AS date, m.lunch, m.dinner
         FROM meals m JOIN users u ON u.id = m.user_id
         WHERE m.meal_date BETWEEN ? AND ? ORDER BY m.meal_date DESC, u.name ASC`,
        [start, end]
      );
      return res.json({
        month,
        meals: rows.map((r) => ({
          id: r.id,
          userId: r.user_id,
          userName: r.user_name,
          date: r.date,
          lunch: r.lunch === 1,
          dinner: r.dinner === 1,
          dailyMeals: r.lunch + r.dinner,
        })),
      });
    }
    const d = date ?? todayString();
    if (!isValidDate(d)) throw badRequest('date must be in YYYY-MM-DD format.');
    res.json(await dailyView(pool, d));
  })
);

// POST /api/meals  { date, lunch, dinner }  -> upsert for the logged-in user (FR-04, UC-02)
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { date, lunch, dinner } = validateMeal(req.body);
    assertOpenMonth(date);

    const result = await withTransaction(async (conn) => {
      await conn.query(
        `INSERT INTO meals (user_id, meal_date, lunch, dinner) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE lunch = ?, dinner = ?`,
        [req.user.id, date, lunch, dinner, lunch, dinner]
      );
      // UC-07: recalculate rate, meal costs and balances for the affected month.
      const ledger = await recalculateMonth(conn, monthOf(date));
      const daily = await dailyView(conn, date);
      return { daily, ledger };
    });
    res.json({ message: 'Meals updated.', ...result });
  })
);

export default router;
