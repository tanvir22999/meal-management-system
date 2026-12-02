import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getLedger } from '../services/archiveService.js';
import { groupUsers } from '../services/calculationService.js';
import { parseMonthParam } from '../utils/validators.js';
import { asyncHandler } from '../utils/httpError.js';

const router = Router();
router.use(requireAuth);

// GET /api/users/overview?month=YYYY-MM  (FR-10) - every registered user's meals, expenses, paid, cost, balance
router.get(
  '/overview',
  asyncHandler(async (req, res) => {
    const month = parseMonthParam(req.query.month);
    const ledger = await getLedger(month);
    res.json({ ...ledger, readOnly: ledger.status !== 'open', groups: groupUsers(ledger) });
  })
);

export default router;
