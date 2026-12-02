// Expenses and payments share the same shape (amount + date + owner), so one factory
// builds both routers. Table/column names below are constants, never user input.
import { Router } from 'express';
import { pool, withTransaction } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';
import { recalculateMonth } from '../services/calculationService.js';
import { getLedger } from '../services/archiveService.js';
import { listExpenses, listPayments, mapExpense, mapPayment } from '../services/reportService.js';
import { validateTransaction, parseMonthParam } from '../utils/validators.js';
import { assertOpenMonth } from '../utils/monthGuard.js';
import { monthOf } from '../utils/dates.js';
import { asyncHandler, badRequest, forbidden, notFound } from '../utils/httpError.js';

const KINDS = {
  expense: {
    table: 'expenses',
    dateCol: 'expense_date',
    key: 'expenses',
    single: 'expense',
    select: `SELECT t.id, t.user_id, u.name AS user_name, t.amount, t.description, t.expense_date AS date, t.created_at
             FROM expenses t JOIN users u ON u.id = t.user_id WHERE t.id = ?`,
    list: listExpenses,
    map: mapExpense,
    ledgerTotal: (l) => l.totals.expenses,
    ledgerUser: (u) => u.expenses,
  },
  payment: {
    table: 'payments',
    dateCol: 'payment_date',
    key: 'payments',
    single: 'payment',
    select: `SELECT t.id, t.user_id, u.name AS user_name, t.amount, t.payment_date AS date, t.created_at
             FROM payments t JOIN users u ON u.id = t.user_id WHERE t.id = ?`,
    list: listPayments,
    map: mapPayment,
    ledgerTotal: (l) => l.totals.payments,
    ledgerUser: (u) => u.paid,
  },
};

export function createTransactionRouter(kind) {
  const k = KINDS[kind];
  const router = Router();
  router.use(requireAuth);

  const fetchOne = async (db, id) => {
    const [rows] = await db.query(k.select, [id]);
    return rows[0] ? k.map(rows[0]) : null;
  };

  // GET /api/expenses | /api/payments ?month=YYYY-MM  - everyone can read everything
  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const month = parseMonthParam(req.query.month);
      const [items, ledger] = await Promise.all([k.list(pool, month), getLedger(month)]);
      res.json({
        month,
        status: ledger.status,
        readOnly: ledger.status !== 'open',
        [k.key]: items,
        count: items.length,
        total: k.ledgerTotal(ledger),
        perUser: ledger.users.map((u) => ({ userId: u.userId, name: u.name, total: k.ledgerUser(u), balance: u.balance, status: u.status })),
        mealRate: ledger.totals.mealRate,
      });
    })
  );

  // POST - create a record owned by the logged-in user (user id always comes from the JWT)
  router.post(
    '/',
    asyncHandler(async (req, res) => {
      const data = validateTransaction(req.body, { kind });
      assertOpenMonth(data.date);

      const result = await withTransaction(async (conn) => {
        const [ins] =
          kind === 'expense'
            ? await conn.query('INSERT INTO expenses (user_id, amount, description, expense_date) VALUES (?, ?, ?, ?)', [req.user.id, data.amount, data.description, data.date])
            : await conn.query('INSERT INTO payments (user_id, amount, payment_date) VALUES (?, ?, ?)', [req.user.id, data.amount, data.date]);
        const ledger = await recalculateMonth(conn, monthOf(data.date));
        return { [k.single]: await fetchOne(conn, ins.insertId), ledger };
      });
      res.status(201).json({ message: `${kind === 'expense' ? 'Expense' : 'Payment'} recorded.`, ...result });
    })
  );

  // PUT /:id - edit your own record (ownership enforced on the server)
  router.put(
    '/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) throw badRequest('Invalid record id.');
      const data = validateTransaction(req.body, { kind });

      const result = await withTransaction(async (conn) => {
        const [rows] = await conn.query(`SELECT user_id, ${k.dateCol} AS date FROM ${k.table} WHERE id = ? FOR UPDATE`, [id]);
        if (!rows.length) throw notFound('Record not found.');
        if (rows[0].user_id !== req.user.id) throw forbidden('You can only edit your own records.');
        assertOpenMonth(rows[0].date); // cannot touch archived history
        assertOpenMonth(data.date);

        if (kind === 'expense')
          await conn.query('UPDATE expenses SET amount = ?, description = ?, expense_date = ? WHERE id = ?', [data.amount, data.description, data.date, id]);
        else await conn.query('UPDATE payments SET amount = ?, payment_date = ? WHERE id = ?', [data.amount, data.date, id]);

        const ledger = await recalculateMonth(conn, monthOf(data.date));
        return { [k.single]: await fetchOne(conn, id), ledger };
      });
      res.json({ message: `${kind === 'expense' ? 'Expense' : 'Payment'} updated.`, ...result });
    })
  );

  // DELETE /:id - remove your own record; the month is recalculated in the same transaction
  router.delete(
    '/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) throw badRequest('Invalid record id.');

      const ledger = await withTransaction(async (conn) => {
        const [rows] = await conn.query(`SELECT user_id, ${k.dateCol} AS date FROM ${k.table} WHERE id = ? FOR UPDATE`, [id]);
        if (!rows.length) throw notFound('Record not found.');
        if (rows[0].user_id !== req.user.id) throw forbidden('You can only delete your own records.');
        assertOpenMonth(rows[0].date); // archived history is immutable
        await conn.query(`DELETE FROM ${k.table} WHERE id = ?`, [id]);
        return recalculateMonth(conn, monthOf(rows[0].date));
      });
      res.json({ message: `${kind === 'expense' ? 'Expense' : 'Payment'} deleted.`, ledger });
    })
  );

  return router;
}
