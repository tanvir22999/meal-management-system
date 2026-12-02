import { Router } from 'express';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { asyncHandler } from '../utils/httpError.js';
import {
  validateRegistration,
  validateMemberUpdate,
  validateStatus,
  validatePasswordReset,
  parseId,
  parseMemberQuery,
  parseMonthParam,
} from '../utils/validators.js';
import * as members from '../services/memberService.js';
import { adminDashboard, overviewReport, monthlyReport } from '../services/adminReportService.js';

const router = Router();
// Every admin endpoint: authenticated, active, and ADMIN - enforced here, not only in the UI.
router.use(requireAuth, requireAdmin);

router.get('/me', (req, res) => res.json({ admin: req.user }));

router.get(
  '/dashboard',
  asyncHandler(async (req, res) => res.json(await adminDashboard(parseMonthParam(req.query.month))))
);

// ---- members
router.get(
  '/members',
  asyncHandler(async (req, res) => res.json(await members.listMembers(parseMemberQuery(req.query))))
);

router.get(
  '/members/:id',
  asyncHandler(async (req, res) => res.json(await members.getMemberDetail(parseId(req.params.id))))
);

router.post(
  '/members',
  asyncHandler(async (req, res) => {
    // Only name / email / password are read; a `role` in the body is ignored - new accounts are always MEMBER.
    const { name, email, password } = validateRegistration(req.body);
    const member = await members.createMember({ name, email, password });
    res.status(201).json({ message: 'Member created.', member });
  })
);

router.put(
  '/members/:id',
  asyncHandler(async (req, res) => {
    const member = await members.updateMember(req.user, parseId(req.params.id), validateMemberUpdate(req.body));
    res.json({ message: 'Member updated.', member });
  })
);

router.patch(
  '/members/:id/status',
  asyncHandler(async (req, res) => {
    const { isActive } = validateStatus(req.body);
    const member = await members.setMemberStatus(req.user, parseId(req.params.id), isActive);
    res.json({ message: isActive ? 'Member activated.' : 'Member deactivated.', member });
  })
);

router.patch(
  '/members/:id/password',
  asyncHandler(async (req, res) => {
    const { password } = validatePasswordReset(req.body);
    await members.resetMemberPassword(req.user, parseId(req.params.id), password);
    res.json({ message: 'Password reset. Existing sessions for this member were signed out.' });
  })
);

router.delete(
  '/members/:id',
  asyncHandler(async (req, res) => {
    await members.deleteMember(req.user, parseId(req.params.id));
    res.json({ message: 'Member deleted.' });
  })
);

// ---- reports
router.get('/reports/overview', asyncHandler(async (_req, res) => res.json(await overviewReport())));
router.get(
  '/reports/monthly',
  asyncHandler(async (req, res) => res.json(await monthlyReport(parseMonthParam(req.query.month))))
);

export default router;
