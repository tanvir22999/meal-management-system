import { Router } from 'express';
import { pool } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';
import { getLedger, listMonthSummaries } from '../services/archiveService.js';
import { groupUsers } from '../services/calculationService.js';
import { mealsByDay, listExpenses, listPayments } from '../services/reportService.js';
import { parseMonthParam } from '../utils/validators.js';
import { isValidMonth } from '../utils/dates.js';
import { asyncHandler, badRequest } from '../utils/httpError.js';

const router = Router();
router.use(requireAuth);

// GET /api/history/months - distinct billing periods with their (archived) summaries
router.get(
  '/months',
  asyncHandler(async (_req, res) => {
    res.json(await listMonthSummaries());
  })
);

// GET /api/history/months/:month - everything for one period, read-only for finished months
router.get(
  '/months/:month',
  asyncHandler(async (req, res) => {
    if (!isValidMonth(req.params.month)) throw badRequest('month must be in YYYY-MM format.');
    const month = parseMonthParam(req.params.month);
    const ledger = await getLedger(month);
    const [expenses, payments, meals] = await Promise.all([listExpenses(pool, month), listPayments(pool, month), mealsByDay(pool, month)]);
    res.json({
      month,
      status: ledger.status,
      readOnly: ledger.status !== 'open',
      archivedAt: ledger.archivedAt ?? null,
      ledger,
      groups: groupUsers(ledger),
      expenses,
      payments,
      mealsByDay: meals,
    });
  })
);

export default router;
